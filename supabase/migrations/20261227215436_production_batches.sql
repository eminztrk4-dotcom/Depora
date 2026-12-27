create table public.production_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  order_line_id uuid not null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null references auth.users(id),
  unique (organization_id, id),
  unique (organization_id, request_id),
  foreign key (organization_id, order_line_id) references public.order_lines(organization_id, id)
);
create index production_batches_line_idx on public.production_batches (organization_id, order_line_id);
create index production_batches_actor_idx on public.production_batches (created_by);

create table public.work_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  batch_id uuid not null,
  position integer not null check (position > 0),
  name text not null check (name ~ '[^[:space:]]'),
  target integer not null check (target > 0),
  unique (organization_id, id),
  unique (organization_id, batch_id, position),
  foreign key (organization_id, batch_id) references public.production_batches(organization_id, id)
);

create table public.work_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  work_order_id uuid not null,
  kind text not null check (kind in ('start','good')),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null references auth.users(id),
  unique (organization_id, request_id),
  foreign key (organization_id, work_order_id) references public.work_orders(organization_id, id)
);
create index work_events_order_idx on public.work_events (organization_id, work_order_id);
create index work_events_actor_idx on public.work_events (created_by);

revoke all on public.production_batches, public.work_orders, public.work_events from public, anon, authenticated;
grant select on public.production_batches, public.work_orders, public.work_events to authenticated;

alter table public.production_batches enable row level security;
create policy production_batches_read_owner on public.production_batches for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

alter table public.work_orders enable row level security;
create policy work_orders_read_owner on public.work_orders for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

alter table public.work_events enable row level security;
create policy work_events_read_owner on public.work_events for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

create trigger link_order_release before insert on public.stock_events
  for each row when (new.kind = 'release' and new.reference like 'order-line:%')
  execute function public.link_order_reservation();

-- Keep the existing reservation guard and reserve batch issue references for start_batch.
create or replace function public.post_stock_event(
  p_organization_id uuid, p_request_id uuid, p_warehouse_id uuid, p_variant_id uuid,
  p_kind text, p_quantity numeric, p_reference text,
  p_destination_id uuid default null, p_reason text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if (p_kind in ('reserve','release') and p_reference like 'order-line:%')
     or (p_kind = 'issue' and p_reference like 'batch:%') then
    raise exception 'Sipariş ve parti hareketleri elle değiştirilemez.' using errcode = '42501';
  end if;
  return public.post_stock_event_internal(p_organization_id, p_request_id, p_warehouse_id,
    p_variant_id, p_kind, p_quantity, p_reference, p_destination_id, p_reason);
end;
$$;

create function public.start_batch(
  p_organization_id uuid, p_request_id uuid, p_order_line_id uuid, p_quantity integer
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.production_batches%rowtype;
  sales_line public.order_lines%rowtype;
  warehouse uuid;
  started bigint;
  batch uuid;
  steps jsonb;
  pending jsonb;
  node jsonb;
  children jsonb;
  recipe uuid;
  component uuid;
  needed numeric;
  consumed numeric;
begin
  -- Reuse the active-owner check and organization lock shared with receipts.
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.production_batches
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.order_line_id, prior.quantity) is distinct from (p_order_line_id, p_quantity) then
      raise exception 'Parti isteği farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select * into sales_line from public.order_lines
    where organization_id = p_organization_id and id = p_order_line_id;
  if sales_line.bom_id is null or sales_line.route_id is null then
    raise exception 'Sipariş satırında sabit reçete ve rota gerekli.' using errcode = '22023';
  end if;
  perform 1 from public.variants v join public.products p
    on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = p_organization_id and v.id = sales_line.variant_id and p.active for share of p;
  if not found then
    raise exception 'Pasif ürün için yeni parti başlatılamaz.' using errcode = '22023';
  end if;
  select warehouse_id into strict warehouse from public.orders
    where organization_id = p_organization_id and id = sales_line.order_id;
  select coalesce(sum(quantity),0) into started from public.production_batches
    where organization_id = p_organization_id and order_line_id = p_order_line_id;
  if p_quantity is null or p_quantity <= 0 or started + p_quantity > sales_line.quantity - sales_line.allocated then
    raise exception 'Parti miktarı kalan üretim ihtiyacına uygun değil.' using errcode = '22023';
  end if;
  select payload->'steps' into strict steps from public.production_versions
    where organization_id = p_organization_id and id = sales_line.route_id
      and variant_id = sales_line.variant_id and kind = 'route';

  -- The order already has a reserve event for each demanded component, even at zero allocation.
  perform v.id from public.variants v where v.organization_id = p_organization_id
    and v.id in (select variant_id from public.stock_events
      where organization_id = p_organization_id and order_line_id = p_order_line_id and kind = 'reserve')
    order by v.id for no key update;

  insert into public.production_batches (organization_id, request_id, order_line_id, quantity, created_by)
    values (p_organization_id, p_request_id, p_order_line_id, p_quantity, auth.uid())
    returning id into batch;

  recipe := sales_line.bom_id;
  component := sales_line.variant_id;
  needed := p_quantity;
  pending := '[]'::jsonb;
  loop
    if needed > 0 then
      if recipe is null then
        raise exception 'Sipariş satırına ayrılan malzeme yetersiz.' using errcode = '22023';
      end if;
      select jsonb_agg(jsonb_build_object(
        'variant', c.value->>'componentId', 'bom', c.value->>'childVersionId',
        'need', needed * (c.value->>'quantityPerUnit')::numeric
      ) order by c.n) into children
      from public.production_versions pv
      cross join lateral jsonb_array_elements(pv.payload->'lines') with ordinality c(value,n)
      where pv.organization_id = p_organization_id and pv.id = recipe
        and pv.variant_id = component and pv.kind = 'bom';
      if children is null then
        raise exception 'Sabit reçete bulunamadı.' using errcode = '23514';
      end if;
      pending := children || pending;
    end if;
    exit when pending = '[]'::jsonb;
    node := pending->0;
    pending := pending - 0;
    component := (node->>'variant')::uuid;
    recipe := (node->>'bom')::uuid;
    needed := (node->>'need')::numeric;

    -- This includes earlier releases in this batch, including shared components.
    select least(needed, coalesce(sum(reserved_delta),0)) into consumed
      from public.stock_events where organization_id = p_organization_id
        and order_line_id = p_order_line_id and warehouse_id = warehouse and variant_id = component;
    if consumed > 0 then
      perform public.post_stock_event_internal(p_organization_id, gen_random_uuid(), warehouse,
        component, 'release', consumed, 'order-line:' || p_order_line_id);
      perform public.post_stock_event_internal(p_organization_id, gen_random_uuid(), warehouse,
        component, 'issue', consumed, 'batch:' || batch);
      needed := needed - consumed;
    end if;
  end loop;

  insert into public.work_orders (organization_id, batch_id, position, name, target)
    select p_organization_id, batch, s.n, s.step, p_quantity
    from jsonb_array_elements_text(steps) with ordinality s(step,n);
  insert into public.work_events (organization_id, request_id, work_order_id, kind, quantity, created_by)
    select p_organization_id, gen_random_uuid(), id, 'start', p_quantity, auth.uid()
    from public.work_orders where organization_id = p_organization_id and batch_id = batch and position = 1;
  if not found then
    raise exception 'Rota boş olamaz.' using errcode = '23514';
  end if;
  return batch;
end;
$$;

create function public.report_work(
  p_organization_id uuid, p_request_id uuid, p_work_order_id uuid, p_kind text, p_quantity integer
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.work_events%rowtype;
  task public.work_orders%rowtype;
  started bigint;
  good bigint;
  available bigint;
  event_id uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.work_events
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.work_order_id, prior.kind, prior.quantity)
       is distinct from (p_work_order_id, p_kind, p_quantity) then
      raise exception 'İş bildirimi farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select * into task from public.work_orders
    where organization_id = p_organization_id and id = p_work_order_id;
  if not found or p_quantity is null or p_quantity <= 0 or p_kind is null or p_kind not in ('start','good') then
    raise exception 'Geçersiz iş bildirimi.' using errcode = '22023';
  end if;
  select coalesce(sum(quantity) filter (where kind = 'start'),0),
         coalesce(sum(quantity) filter (where kind = 'good'),0)
    into started, good from public.work_events
    where organization_id = p_organization_id and work_order_id = task.id;
  if p_kind = 'start' then
    select coalesce(sum(e.quantity),0) into available
      from public.work_orders w join public.work_events e
        on e.organization_id = w.organization_id and e.work_order_id = w.id
      where w.organization_id = p_organization_id and w.batch_id = task.batch_id
        and w.position = task.position - 1 and e.kind = 'good';
    if started + p_quantity > least(available, task.target) then
      raise exception 'Önceki adımda yeterli sağlam ürün yok.' using errcode = '22023';
    end if;
  elsif good + p_quantity > started then
    raise exception 'Sağlam miktar başlatılan miktarı aşamaz.' using errcode = '22023';
  end if;

  insert into public.work_events (organization_id, request_id, work_order_id, kind, quantity, created_by)
    values (p_organization_id, p_request_id, task.id, p_kind, p_quantity, auth.uid())
    returning id into event_id;
  return event_id;
end;
$$;

revoke all on function public.start_batch(uuid,uuid,uuid,integer) from public, anon, authenticated;
revoke all on function public.report_work(uuid,uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.start_batch(uuid,uuid,uuid,integer) to authenticated;
grant execute on function public.report_work(uuid,uuid,uuid,text,integer) to authenticated;
