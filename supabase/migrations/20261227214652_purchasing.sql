alter table public.stock_events add unique (organization_id, id);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  supplier_id uuid not null,
  warehouse_id uuid not null,
  variant_id uuid not null,
  quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric and quantity = trunc(quantity,3)),
  unit_price numeric not null check (unit_price >= 0 and unit_price < 'Infinity'::numeric and unit_price = trunc(unit_price,2)),
  currency text not null check (currency in ('TRY','USD','EUR')),
  expected_date date not null check (isfinite(expected_date)),
  order_line_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, id),
  unique (organization_id, request_id),
  foreign key (organization_id, supplier_id) references public.parties(organization_id, id),
  foreign key (organization_id, warehouse_id) references public.warehouses(organization_id, id),
  foreign key (organization_id, variant_id) references public.variants(organization_id, id),
  foreign key (organization_id, order_line_id) references public.order_lines(organization_id, id)
);

create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  purchase_id uuid not null,
  quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric and quantity = trunc(quantity,3)),
  stock_event_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, request_id),
  unique (organization_id, stock_event_id),
  foreign key (organization_id, purchase_id) references public.purchase_orders(organization_id, id),
  foreign key (organization_id, stock_event_id) references public.stock_events(organization_id, id)
);

create index purchase_supplier_idx on public.purchase_orders (organization_id,supplier_id);
create index purchase_warehouse_idx on public.purchase_orders (organization_id,warehouse_id);
create index purchase_variant_idx on public.purchase_orders (organization_id,variant_id);
create index purchase_line_idx on public.purchase_orders (organization_id,order_line_id,variant_id);
create index purchase_receipts_order_idx on public.purchase_receipts (organization_id,purchase_id);

alter table public.purchase_orders enable row level security;
alter table public.purchase_receipts enable row level security;
revoke all on public.purchase_orders, public.purchase_receipts from public, anon, authenticated;
grant select on public.purchase_orders, public.purchase_receipts to authenticated;

create policy purchase_orders_read_owner on public.purchase_orders for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);
create policy purchase_receipts_read_owner on public.purchase_receipts for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

-- Use the same organization-first lock order as sales approval. All reads of
-- prior requests, committed purchases and receipts happen after this lock.
create function public.lock_purchase_scope(org uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.memberships m where m.organization_id = org
    and m.user_id = auth.uid() and m.active and 'owner' = any(m.roles) for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') = 'repeatable read' then
    raise exception 'Alım için READ COMMITTED veya SERIALIZABLE gerekli.' using errcode = '25000';
  end if;
  perform 1 from public.organizations where id = org for no key update;
end;
$$;
revoke all on function public.lock_purchase_scope(uuid) from public, anon, authenticated;

create function public.create_purchase(
  p_organization_id uuid, p_request_id uuid, p_supplier_id uuid, p_warehouse_id uuid,
  p_variant_id uuid, p_quantity numeric, p_unit_price numeric, p_currency text,
  p_expected_date date, p_order_line_id uuid default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.purchase_orders%rowtype;
  result_id uuid;
  product_unit text;
  root_bom uuid;
  shortage numeric;
  committed numeric;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.purchase_orders
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.supplier_id, prior.warehouse_id, prior.variant_id, prior.quantity, prior.unit_price,
        prior.currency, prior.expected_date, prior.order_line_id) is distinct from
       (p_supplier_id, p_warehouse_id, p_variant_id, p_quantity, p_unit_price,
        p_currency, p_expected_date, p_order_line_id) then
      raise exception 'Alım isteği farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  perform 1 from public.parties where organization_id = p_organization_id and id = p_supplier_id
    and kind = 'supplier' and active for share;
  if not found then
    raise exception 'Aktif tedarikçi gerekli.' using errcode = '22023';
  end if;
  select p.unit into product_unit from public.variants v
    join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = p_organization_id and v.id = p_variant_id
      and p.active and p.kind in ('raw','semi') for share of p;
  if not found or (product_unit in ('adet','paket','panel') and p_quantity <> trunc(p_quantity)) then
    raise exception 'Alım malzemesi veya miktarı geçersiz.' using errcode = '22023';
  end if;

  if p_order_line_id is not null then
    select l.bom_id into root_bom from public.order_lines l
      join public.orders o on o.organization_id = l.organization_id and o.id = l.order_id
      where l.organization_id = p_organization_id and l.id = p_order_line_id
        and o.warehouse_id = p_warehouse_id;
    if root_bom is null then
      raise exception 'Sipariş satırı veya depo geçersiz.' using errcode = '22023';
    end if;

    -- A manufactured intermediate already has its inputs planned. Only buy
    -- leaves in the frozen graph, never substitute a newer recipe.
    if exists (
      with recursive recipes(id) as (
        select root_bom
        union
        select (part->>'childVersionId')::uuid from recipes r
        join public.production_versions pv on pv.organization_id = p_organization_id and pv.id = r.id
        cross join lateral jsonb_array_elements(pv.payload->'lines') part
        where part->>'childVersionId' is not null
      )
      select 1 from recipes r join public.production_versions pv on pv.id = r.id
        where pv.organization_id = p_organization_id and pv.variant_id = p_variant_id
    ) then
      raise exception 'Üretilecek yarı mamul alıma bağlanamaz.' using errcode = '22023';
    end if;

    -- Receipt reservations are always full, so their contribution to this
    -- original shortage is zero. Count each purchase once, including received units.
    select coalesce(sum(quantity - reserved_delta),0) into shortage from public.stock_events
      where organization_id = p_organization_id and order_line_id = p_order_line_id
        and warehouse_id = p_warehouse_id and variant_id = p_variant_id and kind = 'reserve';
    select coalesce(sum(quantity),0) into committed from public.purchase_orders
      where organization_id = p_organization_id and order_line_id = p_order_line_id
        and variant_id = p_variant_id;
    if p_quantity > shortage - committed then
      raise exception 'Alım miktarı açık ihtiyacı aşıyor.' using errcode = '22023';
    end if;
  end if;

  insert into public.purchase_orders (organization_id,request_id,supplier_id,warehouse_id,variant_id,
    quantity,unit_price,currency,expected_date,order_line_id)
  values (p_organization_id,p_request_id,p_supplier_id,p_warehouse_id,p_variant_id,
    p_quantity,p_unit_price,p_currency,p_expected_date,p_order_line_id)
  returning id into result_id;
  return result_id;
end;
$$;

create function public.receive_purchase(
  p_organization_id uuid, p_request_id uuid, p_purchase_id uuid, p_quantity numeric
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.purchase_receipts%rowtype;
  purchase public.purchase_orders%rowtype;
  received numeric;
  receipt_event uuid;
  reservation uuid;
  result_id uuid;
begin
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.purchase_receipts where organization_id = p_organization_id
    and request_id = p_request_id;
  if found then
    if (prior.purchase_id, prior.quantity) is distinct from (p_purchase_id, p_quantity) then
      raise exception 'Kabul isteği farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select po.* into purchase from public.purchase_orders po
    join public.parties s on s.organization_id = po.organization_id and s.id = po.supplier_id
    where po.organization_id = p_organization_id and po.id = p_purchase_id
      and s.active and s.kind = 'supplier' for share of s;
  if not found then
    raise exception 'Alım veya aktif tedarikçi bulunamadı.' using errcode = '22023';
  end if;
  select coalesce(sum(quantity),0) into received from public.purchase_receipts
    where organization_id = p_organization_id and purchase_id = p_purchase_id;
  if p_quantity > purchase.quantity - received then
    raise exception 'Kabul miktarı kalan alımı aşıyor.' using errcode = '22023';
  end if;

  receipt_event := public.post_stock_event_internal(p_organization_id, gen_random_uuid(),
    purchase.warehouse_id, purchase.variant_id, 'receipt', p_quantity, 'purchase:' || purchase.id);
  if purchase.order_line_id is not null then
    reservation := public.post_stock_event_internal(p_organization_id, gen_random_uuid(),
      purchase.warehouse_id, purchase.variant_id, 'reserve', p_quantity, 'order-line:' || purchase.order_line_id);
    perform 1 from public.stock_events where id = reservation and organization_id = p_organization_id
      and order_line_id = purchase.order_line_id and reserved_delta = p_quantity;
    if not found then
      raise exception 'Kabulün tamamı siparişe ayrılamadı.' using errcode = '23514';
    end if;
  end if;
  insert into public.purchase_receipts (organization_id,request_id,purchase_id,quantity,stock_event_id)
    values (p_organization_id,p_request_id,p_purchase_id,p_quantity,receipt_event)
    returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.create_purchase(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,date,uuid)
  from public, anon, authenticated;
grant execute on function public.create_purchase(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,date,uuid)
  to authenticated;
revoke all on function public.receive_purchase(uuid,uuid,uuid,numeric) from public, anon, authenticated;
grant execute on function public.receive_purchase(uuid,uuid,uuid,numeric) to authenticated;
