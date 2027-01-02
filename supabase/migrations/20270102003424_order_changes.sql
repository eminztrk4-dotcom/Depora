alter table public.orders
  add column closed_reason text,
  add column replacement_id uuid,
  add column change_request_id uuid,
  add unique (organization_id, change_request_id),
  add unique (organization_id, replacement_id),
  add foreign key (organization_id, replacement_id) references public.orders(organization_id, id),
  add check (replacement_id is null or (replacement_id <> id and change_request_id is not null)),
  add check ((closed_reason is null) = (change_request_id is null)),
  add check (closed_reason ~ '[^[:space:]]');

-- Check after the stock reference trigger has resolved order_line_id.
-- A shared parent lock also serializes direct cost inserts against closure.
create function public.guard_open_order_line() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  linked_line uuid;
  closed uuid;
begin
  if tg_table_name = 'cost_reports' then
    linked_line := new.line_id;
  else
    linked_line := new.order_line_id;
  end if;
  if linked_line is null then return new; end if;

  select o.change_request_id into closed
    from public.order_lines l join public.orders o
      on o.organization_id = l.organization_id and o.id = l.order_id
    where l.organization_id = new.organization_id and l.id = linked_line
    for share of o;
  if closed is not null then
    raise exception 'Kapatılan sipariş satırına işlem eklenemez.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_open_order_line() from public, anon, authenticated;

create trigger guard_open_order_line after insert on public.purchase_orders
  for each row execute function public.guard_open_order_line();
create trigger guard_open_order_line after insert on public.production_batches
  for each row execute function public.guard_open_order_line();
create trigger guard_open_order_line after insert on public.shipments
  for each row execute function public.guard_open_order_line();
create trigger guard_open_order_line after insert on public.cost_reports
  for each row execute function public.guard_open_order_line();
create trigger guard_open_order_line after insert on public.stock_events
  for each row execute function public.guard_open_order_line();

create function public.change_sales_order(
  p_organization_id uuid, p_request_id uuid, p_order_id uuid,
  p_reason text, p_replacement jsonb default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  original public.orders%rowtype;
  prior_replacement jsonb;
  new_id uuid;
  due_on date;
begin
  perform public.lock_purchase_scope(p_organization_id);
  if p_request_id is null or p_reason is null or p_reason !~ '[^[:space:]]' then
    raise exception 'İstek kimliği ve değişiklik gerekçesi gerekli.' using errcode = '22023';
  end if;

  select * into original from public.orders
    where organization_id = p_organization_id and id = p_order_id for update;
  if not found then
    raise exception 'Sipariş bulunamadı.' using errcode = '22023';
  end if;

  -- Compare against the immutable replacement lines, even after a later revision.
  if original.change_request_id = p_request_id then
    if original.replacement_id is not null then
      select jsonb_build_object('address', o.address, 'dueDate', to_char(o.due_date,'YYYY-MM-DD'),
        'lines', jsonb_agg(jsonb_build_object('variantId', l.variant_id, 'quantity', l.quantity,
          'unitPrice', l.unit_price) order by l.position))
        into strict prior_replacement
        from public.orders o join public.order_lines l
          on l.organization_id = o.organization_id and l.order_id = o.id
        where o.organization_id = p_organization_id and o.id = original.replacement_id
        group by o.id;
    end if;
    if original.closed_reason is distinct from p_reason or prior_replacement is distinct from p_replacement then
      raise exception 'Değişiklik isteği farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return coalesce(original.replacement_id, original.id);
  end if;
  if original.change_request_id is not null or exists (
    select 1 from public.orders where organization_id = p_organization_id and change_request_id = p_request_id
  ) then
    raise exception 'Sipariş kapalı veya istek kimliği kullanılmış.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.order_lines l
    where l.organization_id = p_organization_id and l.order_id = p_order_id and (
      exists (select 1 from public.purchase_orders p where p.organization_id = l.organization_id and p.order_line_id = l.id)
      or exists (select 1 from public.production_batches b where b.organization_id = l.organization_id and b.order_line_id = l.id)
      or exists (select 1 from public.shipments s where s.organization_id = l.organization_id and s.order_line_id = l.id)
      or exists (select 1 from public.cost_reports c where c.organization_id = l.organization_id and c.line_id = l.id)
    )
  ) then
    raise exception 'Alım, parti, sevkiyat veya maliyet kaydı olan sipariş değiştirilemez.' using errcode = '22023';
  end if;

  if p_replacement is not null then
    if jsonb_typeof(p_replacement) <> 'object'
       or jsonb_typeof(p_replacement->'address') is distinct from 'string'
       or jsonb_typeof(p_replacement->'dueDate') is distinct from 'string'
       or jsonb_typeof(p_replacement->'lines') is distinct from 'array'
       or p_replacement - array['address','dueDate','lines'] <> '{}'::jsonb
       or p_replacement->>'dueDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Revizyon adresi, teslim tarihi veya satırları geçersiz.' using errcode = '22023';
    end if;
    due_on := (p_replacement->>'dueDate')::date;
  end if;

  -- Lock in the same order as approval. Release net holds only, including
  -- products deactivated since approval, without making a physical movement.
  perform v.id from public.variants v
    where v.organization_id = p_organization_id and v.id in (
      select e.variant_id from public.stock_events e join public.order_lines l
        on l.organization_id = e.organization_id and l.id = e.order_line_id
      where l.organization_id = p_organization_id and l.order_id = p_order_id
    ) order by v.id for no key update;

  insert into public.stock_events (organization_id,request_id,warehouse_id,variant_id,
    kind,quantity,reference,reason,physical_delta,reserved_delta,created_by)
  select p_organization_id,gen_random_uuid(),e.warehouse_id,e.variant_id,
    'release',sum(e.reserved_delta),'order-line:' || l.id,p_reason,0,-sum(e.reserved_delta),auth.uid()
    from public.stock_events e join public.order_lines l
      on l.organization_id = e.organization_id and l.id = e.order_line_id
    where l.organization_id = p_organization_id and l.order_id = p_order_id
    group by l.id,e.warehouse_id,e.variant_id
    having sum(e.reserved_delta) > 0;

  if p_replacement is not null then
    new_id := public.approve_sales_order(p_organization_id,gen_random_uuid(),original.customer_id,
      original.warehouse_id,p_replacement->>'address',due_on,p_replacement->'lines');
  end if;
  update public.orders set closed_reason = p_reason, replacement_id = new_id, change_request_id = p_request_id
    where organization_id = p_organization_id and id = p_order_id;
  return coalesce(new_id,p_order_id);
end;
$$;

revoke all on function public.change_sales_order(uuid,uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.change_sales_order(uuid,uuid,uuid,text,jsonb) to authenticated;
