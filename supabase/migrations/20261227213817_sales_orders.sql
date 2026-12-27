alter table public.parties add unique (organization_id, id);
alter table public.production_versions add unique (organization_id, variant_id, id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  customer_id uuid not null,
  warehouse_id uuid not null,
  address text not null check (address ~ '[^[:space:]]'),
  due_date date not null check (isfinite(due_date)),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, id),
  unique (organization_id, request_id),
  foreign key (organization_id, customer_id) references public.parties(organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses(organization_id, id)
);

create table public.order_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  position integer not null check (position > 0),
  variant_id uuid not null,
  quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
  unit_price numeric not null check (unit_price = trunc(unit_price, 2) and unit_price >= 0 and unit_price < 'Infinity'::numeric),
  allocated numeric not null check (allocated between 0 and quantity),
  bom_id uuid,
  route_id uuid,
  unique (organization_id, id),
  unique (organization_id, order_id, position),
  foreign key (organization_id, order_id) references public.orders(organization_id, id),
  foreign key (organization_id, variant_id) references public.variants(organization_id, id),
  foreign key (organization_id, variant_id, bom_id)
    references public.production_versions(organization_id, variant_id, id),
  foreign key (organization_id, variant_id, route_id)
    references public.production_versions(organization_id, variant_id, id)
);

alter table public.stock_events
  add column order_line_id uuid,
  add foreign key (organization_id, order_line_id) references public.order_lines(organization_id, id);

create index orders_customer_idx on public.orders (organization_id, customer_id);
create index orders_warehouse_idx on public.orders (organization_id, warehouse_id);
create index order_lines_variant_idx on public.order_lines (organization_id, variant_id);
create index stock_events_order_line_idx on public.stock_events (organization_id, order_line_id)
  where order_line_id is not null;

alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
revoke all on public.orders, public.order_lines from public, anon, authenticated;
grant select on public.orders, public.order_lines to authenticated;

create policy orders_read_owner on public.orders for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);
create policy order_lines_read_owner on public.order_lines for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

-- Keep one stock calculation. Only the approval function can use the order namespace.
alter function public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)
  rename to post_stock_event_internal;
revoke all on function public.post_stock_event_internal(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)
  from public, anon, authenticated;

create function public.post_stock_event(
  p_organization_id uuid, p_request_id uuid, p_warehouse_id uuid, p_variant_id uuid,
  p_kind text, p_quantity numeric, p_reference text,
  p_destination_id uuid default null, p_reason text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if p_kind in ('reserve','release') and p_reference like 'order-line:%' then
    raise exception 'Sipariş rezervasyonu elle değiştirilemez.' using errcode = '42501';
  end if;
  return public.post_stock_event_internal(p_organization_id, p_request_id, p_warehouse_id,
    p_variant_id, p_kind, p_quantity, p_reference, p_destination_id, p_reason);
end;
$$;
revoke all on function public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)
  to authenticated;

-- Link at insertion so the stock ledger remains append-only.
create function public.link_order_reservation() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.order_line_id := split_part(new.reference, ':', 2)::uuid;
  return new;
end;
$$;
revoke all on function public.link_order_reservation() from public, anon, authenticated;
create trigger link_order_reservation before insert on public.stock_events
  for each row when (new.kind = 'reserve' and new.reference like 'order-line:%')
  execute function public.link_order_reservation();

create function public.approve_sales_order(
  p_organization_id uuid, p_request_id uuid, p_customer_id uuid, p_warehouse_id uuid,
  p_address text, p_due_date date, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.orders%rowtype;
  prior_lines jsonb;
  new_order uuid;
  line_id uuid;
  line_no integer := 0;
  item jsonb;
  target uuid;
  demand numeric;
  event_id uuid;
  ready numeric;
  bom uuid;
  route uuid;
  pending jsonb;
  node jsonb;
  shortfall numeric;
  children jsonb;
begin
  perform 1 from public.memberships m
    where m.organization_id = p_organization_id and m.user_id = auth.uid()
      and m.active and 'owner' = any(m.roles) for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;

  -- Same lock as save_production_version: freeze root versions and serialize retries.
  perform 1 from public.organizations where id = p_organization_id for no key update;
  select * into prior from public.orders
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    select jsonb_agg(jsonb_build_object('variantId', variant_id, 'quantity', quantity,
      'unitPrice', unit_price) order by position) into prior_lines
      from public.order_lines where organization_id = p_organization_id and order_id = prior.id;
    if (prior.customer_id, prior.warehouse_id, prior.address, prior.due_date, prior_lines)
       is distinct from (p_customer_id, p_warehouse_id, p_address, p_due_date, p_lines) then
      raise exception 'Aynı istek anahtarı farklı içerikle kullanılamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  perform 1 from public.parties where organization_id = p_organization_id and id = p_customer_id
    and kind = 'customer' and active for share;
  if not found then
    raise exception 'Aktif müşteri gerekli.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or p_lines = '[]'::jsonb then
    raise exception 'En az bir sipariş satırı gerekli.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) row_item
    group by row_item->>'variantId' having count(*) > 1) then
    raise exception 'Aynı varyantı tek satırda birleştirin.' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(item->'variantId') is distinct from 'string'
       or jsonb_typeof(item->'quantity') is distinct from 'number'
       or jsonb_typeof(item->'unitPrice') is distinct from 'number'
       or item - array['variantId','quantity','unitPrice'] <> '{}'::jsonb
       or item->>'variantId' <> ((item->>'variantId')::uuid)::text then
      raise exception 'Geçersiz sipariş satırı.' using errcode = '22023';
    end if;
  end loop;

  insert into public.orders (organization_id, request_id, customer_id, warehouse_id, address, due_date)
    values (p_organization_id, p_request_id, p_customer_id, p_warehouse_id, p_address, p_due_date)
    returning id into new_order;

  -- Acquire every reachable stock lock in UUID order before the first balance read.
  perform v.id from public.variants v
  where v.organization_id = p_organization_id and v.id in (
    with recursive graph(variant_id, bom_id) as (
      select (value->>'variantId')::uuid, (
        select pv.id from public.production_versions pv
        where pv.organization_id = p_organization_id and pv.variant_id = (value->>'variantId')::uuid
          and pv.kind = 'bom' order by pv.version desc limit 1
      ) from jsonb_array_elements(p_lines)
      union
      select (c.value->>'componentId')::uuid, (c.value->>'childVersionId')::uuid
      from graph g join public.production_versions pv
        on pv.organization_id = p_organization_id and pv.id = g.bom_id and pv.variant_id = g.variant_id
      cross join lateral jsonb_array_elements(pv.payload->'lines') c
    ) select variant_id from graph
  ) order by v.id for no key update;

  for item in select value from jsonb_array_elements(p_lines) loop
    line_no := line_no + 1;
    target := (item->>'variantId')::uuid;
    demand := (item->>'quantity')::numeric;
    perform 1 from public.variants v join public.products p
      on p.organization_id = v.organization_id and p.id = v.product_id
      where v.organization_id = p_organization_id and v.id = target
        and p.kind = 'finished' and p.active for share of p;
    if not found then
      raise exception 'Aktif mamul gerekli.' using errcode = '22023';
    end if;

    insert into public.order_lines (organization_id, order_id, position, variant_id, quantity, unit_price, allocated)
      values (p_organization_id, new_order, line_no, target, demand, (item->>'unitPrice')::numeric, 0)
      returning id into line_id;

    event_id := public.post_stock_event_internal(p_organization_id, gen_random_uuid(),
      p_warehouse_id, target, 'reserve', demand, 'order-line:' || line_id);
    select reserved_delta into strict ready from public.stock_events where id = event_id;
    bom := null;
    route := null;
    if ready < demand then
      select id into bom from public.production_versions
        where organization_id = p_organization_id and variant_id = target and kind = 'bom'
        order by version desc limit 1;
      select id into route from public.production_versions
        where organization_id = p_organization_id and variant_id = target and kind = 'route'
        order by version desc limit 1;
    end if;
    update public.order_lines set allocated = ready, bom_id = bom, route_id = route
      where id = line_id;

    -- Expand only uncovered demand, always following the version pinned by the parent.
    pending := '[]'::jsonb;
    shortfall := demand - ready;
    loop
      if bom is not null and shortfall > 0 then
        select jsonb_agg(jsonb_build_object(
          'variant', c.value->>'componentId', 'bom', c.value->>'childVersionId',
          'need', shortfall * (c.value->>'quantityPerUnit')::numeric
        ) order by c.n) into strict children
        from public.production_versions pv
        cross join lateral jsonb_array_elements(pv.payload->'lines') with ordinality c(value,n)
        where pv.organization_id = p_organization_id and pv.id = bom and pv.variant_id = target;
        if children is null then
          raise exception 'Sabitlenen reçete bulunamadı.' using errcode = '23514';
        end if;
        pending := children || pending;
      end if;
      exit when pending = '[]'::jsonb;
      node := pending->0;
      pending := pending - 0;
      target := (node->>'variant')::uuid;
      bom := (node->>'bom')::uuid;
      demand := (node->>'need')::numeric;
      event_id := public.post_stock_event_internal(p_organization_id, gen_random_uuid(),
        p_warehouse_id, target, 'reserve', demand, 'order-line:' || line_id);
      select demand - reserved_delta into strict shortfall from public.stock_events where id = event_id;
    end loop;
  end loop;
  return new_order;
end;
$$;
revoke all on function public.approve_sales_order(uuid,uuid,uuid,uuid,text,date,jsonb)
  from public, anon, authenticated;
grant execute on function public.approve_sales_order(uuid,uuid,uuid,uuid,text,date,jsonb)
  to authenticated;
