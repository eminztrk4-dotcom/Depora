create table public.finished_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, request_id),
  foreign key (organization_id, batch_id) references public.production_batches(organization_id, id)
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  order_line_id uuid not null,
  vehicle text not null check (vehicle ~ '[^[:space:]]'),
  quantity integer not null check (quantity > 0),
  packages jsonb not null,
  -- Preserve the original request for retries after dispatch changes loaded flags.
  prepared_packages jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  dispatched_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, request_id),
  foreign key (organization_id, order_line_id) references public.order_lines(organization_id, id)
);

create table public.delivery_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  shipment_id uuid not null,
  request_id uuid not null,
  quantity integer not null check (quantity > 0),
  kind text not null check (kind in ('delivered','damaged','rejected','missing','returned')),
  reason text,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, request_id),
  foreign key (organization_id, shipment_id) references public.shipments(organization_id, id),
  check (kind = 'delivered' or (reason is not null and reason ~ '[^[:space:]]'))
);

create index finished_receipts_batch_idx on public.finished_receipts (organization_id,batch_id);
create index shipments_line_idx on public.shipments (organization_id,order_line_id);
create index delivery_events_shipment_idx on public.delivery_events (organization_id,shipment_id);

revoke all on public.finished_receipts, public.shipments, public.delivery_events from public, anon, authenticated;
grant select on public.finished_receipts, public.shipments, public.delivery_events to authenticated;

alter table public.finished_receipts enable row level security;
create policy finished_receipts_read_owner on public.finished_receipts for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

alter table public.shipments enable row level security;
create policy shipments_read_owner on public.shipments for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

alter table public.delivery_events enable row level security;
create policy delivery_events_read_owner on public.delivery_events for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

-- Reuse the owner check and organization lock shared with production and sales.
create function public.accept_finished(
  p_organization_id uuid, p_request_id uuid, p_batch_id uuid, p_quantity integer
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.finished_receipts%rowtype;
  line_id uuid;
  warehouse uuid;
  variant uuid;
  completed bigint;
  received bigint;
  result_id uuid;
  reservation uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.finished_receipts
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.batch_id,prior.quantity) is distinct from (p_batch_id,p_quantity) then
      raise exception 'Mamul kabul isteği değiştirilemez.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select l.id,o.warehouse_id,l.variant_id into line_id,warehouse,variant
    from public.production_batches b
    join public.order_lines l on l.organization_id = b.organization_id and l.id = b.order_line_id
    join public.orders o on o.organization_id = l.organization_id and o.id = l.order_id
    where b.organization_id = p_organization_id and b.id = p_batch_id;
  if not found then
    raise exception 'Parti bulunamadı.' using errcode = '22023';
  end if;
  select coalesce(sum(quantity),0) into completed from public.work_events
    where organization_id = p_organization_id and kind = 'good' and work_order_id = (
      select id from public.work_orders where organization_id = p_organization_id and batch_id = p_batch_id
      order by position desc limit 1
    );
  select coalesce(sum(quantity),0) into received from public.finished_receipts
    where organization_id = p_organization_id and batch_id = p_batch_id;
  if p_quantity is null or p_quantity <= 0 or received + p_quantity > completed then
    raise exception 'Kabul miktarı son adımdaki sağlam adede uygun değil.' using errcode = '22023';
  end if;

  insert into public.finished_receipts (organization_id,request_id,batch_id,quantity)
    values (p_organization_id,p_request_id,p_batch_id,p_quantity) returning id into result_id;
  perform public.post_stock_event_internal(p_organization_id,gen_random_uuid(),warehouse,
    variant,'receipt',p_quantity,'finished:' || result_id);
  reservation := public.post_stock_event_internal(p_organization_id,gen_random_uuid(),warehouse,
    variant,'reserve',p_quantity,'order-line:' || line_id);
  perform 1 from public.stock_events where id = reservation and organization_id = p_organization_id
    and order_line_id = line_id and reserved_delta = p_quantity;
  if not found then
    raise exception 'Mamul siparişe ayrılamadı.' using errcode = '23514';
  end if;
  return result_id;
end;
$$;

create function public.prepare_shipment(
  p_organization_id uuid,p_request_id uuid,p_order_line_id uuid,p_vehicle text,p_quantity integer,p_packages jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.shipments%rowtype;
  sales_line public.order_lines%rowtype;
  received numeric;
  prepared bigint;
  result_id uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.shipments where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.order_line_id,prior.vehicle,prior.quantity,prior.prepared_packages)
       is distinct from (p_order_line_id,p_vehicle,p_quantity,p_packages) then
      raise exception 'Sevkiyat isteği değiştirilemez.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select * into sales_line from public.order_lines where organization_id = p_organization_id and id = p_order_line_id;
  if not found or p_quantity is null or p_quantity <= 0 or p_vehicle is null or p_vehicle !~ '[^[:space:]]' then
    raise exception 'Sipariş satırı, araç veya miktar geçersiz.' using errcode = '22023';
  end if;
  select coalesce(sum(r.quantity),0) into received from public.finished_receipts r
    join public.production_batches b on b.organization_id = r.organization_id and b.id = r.batch_id
    where b.organization_id = p_organization_id and b.order_line_id = p_order_line_id;
  select coalesce(sum(quantity),0) into prepared from public.shipments
    where organization_id = p_organization_id and order_line_id = p_order_line_id;
  if prepared + p_quantity > least(sales_line.quantity, sales_line.allocated + received) then
    raise exception 'Hazır miktar veya sipariş adedi aşıldı.' using errcode = '22023';
  end if;

  if jsonb_typeof(p_packages) is distinct from 'array' then
    raise exception 'Paket listesi gerekli.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_packages) p
    where jsonb_typeof(p->'groupNo') is distinct from 'number'
       or jsonb_typeof(p->'name') is distinct from 'string'
       or jsonb_typeof(p->'loaded') is distinct from 'boolean'
       or p->>'name' !~ '[^[:space:]]'
       or p - array['groupNo','name','loaded'] <> '{}'::jsonb) then
    raise exception 'Geçersiz paket bilgisi.' using errcode = '22023';
  end if;
  if (select count(distinct g) <> p_quantity or min(g) < 1 or max(g) > p_quantity
        or bool_or(g <> trunc(g)) or count(distinct (g,label)) <> count(*)
      from (select (p->>'groupNo')::numeric g,
        lower(translate(btrim(p->>'name', E' \t\n\r\f\013'),'IİÇĞÖŞÜ','ıiçğöşü')) label
        from jsonb_array_elements(p_packages) p) groups_by_name) then
    raise exception 'Paket grupları eksik, geçersiz veya tekrarlı.' using errcode = '22023';
  end if;

  insert into public.shipments (organization_id,request_id,order_line_id,vehicle,quantity,packages,prepared_packages)
    values (p_organization_id,p_request_id,p_order_line_id,p_vehicle,p_quantity,p_packages,p_packages)
    returning id into result_id;
  return result_id;
end;
$$;

create function public.dispatch_shipment(
  p_organization_id uuid,p_shipment_id uuid,p_packages jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  shipment public.shipments%rowtype;
  loaded_packages jsonb;
  warehouse uuid;
  variant uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into shipment from public.shipments where organization_id = p_organization_id and id = p_shipment_id;
  if not found then
    raise exception 'Sevkiyat bulunamadı.' using errcode = '22023';
  end if;
  select jsonb_agg(jsonb_set(p.item,'{loaded}','true'::jsonb) order by p.n)
    into loaded_packages from jsonb_array_elements(shipment.prepared_packages) with ordinality p(item,n);
  if p_packages is distinct from loaded_packages then
    raise exception 'Tüm paketler aynı sırada ve eksiksiz yüklenmelidir.' using errcode = '22023';
  end if;
  if shipment.dispatched_at is not null then return shipment.id; end if;

  select o.warehouse_id,l.variant_id into strict warehouse,variant from public.order_lines l
    join public.orders o on o.organization_id = l.organization_id and o.id = l.order_id
    where l.organization_id = p_organization_id and l.id = shipment.order_line_id;
  perform public.post_stock_event_internal(p_organization_id,gen_random_uuid(),warehouse,
    variant,'release',shipment.quantity,'order-line:' || shipment.order_line_id);
  perform public.post_stock_event_internal(p_organization_id,gen_random_uuid(),warehouse,
    variant,'issue',shipment.quantity,'shipment:' || shipment.id);
  update public.shipments set packages = p_packages, dispatched_at = clock_timestamp()
    where organization_id = p_organization_id and id = shipment.id;
  return shipment.id;
end;
$$;

create function public.record_delivery(
  p_organization_id uuid,p_request_id uuid,p_shipment_id uuid,p_kind text,p_quantity integer,p_reason text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.delivery_events%rowtype;
  shipped integer;
  consumed bigint;
  net_delivered bigint;
  result_id uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.delivery_events
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.shipment_id,prior.kind,prior.quantity,prior.reason)
        is distinct from (p_shipment_id,p_kind,p_quantity,p_reason) then
      raise exception 'Teslim isteği değiştirilemez.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select quantity into shipped from public.shipments
    where organization_id = p_organization_id and id = p_shipment_id and dispatched_at is not null;
  if not found or p_quantity is null or p_quantity <= 0 or p_kind is null
     or p_kind not in ('delivered','damaged','rejected','missing','returned')
     or (p_kind <> 'delivered' and (p_reason is null or p_reason !~ '[^[:space:]]')) then
    raise exception 'Sefer, teslim miktarı, tür veya gerekçe geçersiz.' using errcode = '22023';
  end if;

  -- Returns lower net deliveries but never reopen dispatch capacity or restore stock.
  select coalesce(sum(quantity) filter (where kind <> 'returned'),0),
         coalesce(sum(case kind when 'delivered' then quantity when 'returned' then -quantity else 0 end),0)
    into consumed,net_delivered from public.delivery_events
    where organization_id = p_organization_id and shipment_id = p_shipment_id;
  if (p_kind = 'returned' and p_quantity > net_delivered)
     or (p_kind <> 'returned' and p_quantity > shipped - consumed) then
    raise exception 'Seferde kalan miktar aşıldı.' using errcode = '22023';
  end if;
  insert into public.delivery_events (organization_id,request_id,shipment_id,kind,quantity,reason)
    values (p_organization_id,p_request_id,p_shipment_id,p_kind,p_quantity,p_reason)
    returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.accept_finished(uuid,uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.accept_finished(uuid,uuid,uuid,integer) to authenticated;
revoke all on function public.prepare_shipment(uuid,uuid,uuid,text,integer,jsonb) from public, anon, authenticated;
grant execute on function public.prepare_shipment(uuid,uuid,uuid,text,integer,jsonb) to authenticated;
revoke all on function public.dispatch_shipment(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.dispatch_shipment(uuid,uuid,jsonb) to authenticated;
revoke all on function public.record_delivery(uuid,uuid,uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.record_delivery(uuid,uuid,uuid,text,integer,text) to authenticated;
