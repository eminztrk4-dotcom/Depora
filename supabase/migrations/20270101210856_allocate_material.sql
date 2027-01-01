-- Only order approval can create a partially filled line reservation.
-- Linked purchases cover their entire commitment, including units already received.
-- Full receipt reservations add zero demand. Later releases consume stock, not demand.
create function public.open_material_need(
  p_organization_id uuid, p_order_line_id uuid, p_warehouse_id uuid, p_variant_id uuid
) returns numeric language sql stable set search_path = ''
as $$
  select coalesce((
    select sum(case when e.reason = 'allocate_material' then -e.reserved_delta
                    else e.quantity - e.reserved_delta end)
    from public.stock_events e
    where e.organization_id = p_organization_id and e.order_line_id = p_order_line_id
      and e.warehouse_id = p_warehouse_id and e.variant_id = p_variant_id and e.kind = 'reserve'
  ),0) - coalesce((
    select sum(po.quantity) from public.purchase_orders po
    where po.organization_id = p_organization_id and po.order_line_id = p_order_line_id
      and po.warehouse_id = p_warehouse_id and po.variant_id = p_variant_id
  ),0)
$$;
revoke all on function public.open_material_need(uuid,uuid,uuid,uuid) from public, anon, authenticated;

create function public.allocate_material(
  p_organization_id uuid, p_request_id uuid, p_order_line_id uuid, p_variant_id uuid, p_quantity numeric
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  prior public.stock_events%rowtype;
  warehouse uuid;
  root_bom uuid;
  event_id uuid;
begin
  -- Same active owner check and organization lock as purchase creation and receipt.
  perform public.lock_purchase_scope(p_organization_id);
  select * into prior from public.stock_events
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.kind, prior.reason, prior.order_line_id, prior.variant_id, prior.quantity)
        is distinct from ('reserve'::text, 'allocate_material'::text, p_order_line_id, p_variant_id, p_quantity)
        or prior.order_line_id is null then
      raise exception 'İstek anahtarı farklı içerikle kullanılamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select o.warehouse_id,l.bom_id into warehouse,root_bom from public.order_lines l
    join public.orders o on o.organization_id = l.organization_id and o.id = l.order_id
    where l.organization_id = p_organization_id and l.id = p_order_line_id and l.bom_id is not null;
  if not found then
    raise exception 'Reçeteli sipariş satırı gerekli.' using errcode = '22023';
  end if;

  perform 1 from public.variants v
    join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = p_organization_id and v.id = p_variant_id and p.active and p.kind in ('raw','semi')
    for no key update of v for share of p;
  if not found then
    raise exception 'Aktif malzeme gerekli.' using errcode = '22023';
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
      raise exception 'Üretilecek yarı mamul ayrıca ayrılamaz.' using errcode = '22023';
    end if;

  if p_quantity is null or p_quantity <= 0 or p_quantity > public.open_material_need(
    p_organization_id, p_order_line_id, warehouse, p_variant_id
  ) then
    raise exception 'Tahsis miktarı açık hammadde ihtiyacına uygun değil.' using errcode = '22023';
  end if;

  -- The stock API enforces unit precision and locks the balance. Reject partial fills.
  event_id := public.post_stock_event_internal(p_organization_id, p_request_id, warehouse,
    p_variant_id, 'reserve', p_quantity, 'order-line:' || p_order_line_id, null, 'allocate_material');
  perform 1 from public.stock_events where id = event_id and organization_id = p_organization_id
    and order_line_id = p_order_line_id and reserved_delta = p_quantity;
  if not found then
    raise exception 'Serbest hammadde miktarı yetersiz.' using errcode = '22023';
  end if;
  return event_id;
end;
$$;

revoke all on function public.allocate_material(uuid,uuid,uuid,uuid,numeric) from public, anon, authenticated;
grant execute on function public.allocate_material(uuid,uuid,uuid,uuid,numeric) to authenticated;

create or replace function public.create_purchase(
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

    if p_quantity > public.open_material_need(
      p_organization_id, p_order_line_id, p_warehouse_id, p_variant_id
    ) then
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
