alter table public.warehouses add constraint warehouses_organization_id_key
  unique (organization_id, id);

create table public.stock_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  warehouse_id uuid not null,
  variant_id uuid not null,
  kind text not null check (kind in ('receipt','issue','count','transfer','reserve','release')),
  quantity numeric not null check (
    quantity < 'Infinity'::numeric and quantity = trunc(quantity, 3)
    and (quantity > 0 or (kind = 'count' and quantity = 0))
  ),
  reference text not null check (reference ~ '[^[:space:]]'),
  destination_id uuid,
  reason text,
  physical_delta numeric not null,
  reserved_delta numeric not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, request_id),
  foreign key (organization_id, warehouse_id) references public.warehouses(organization_id, id),
  foreign key (organization_id, destination_id) references public.warehouses(organization_id, id),
  foreign key (organization_id, variant_id) references public.variants(organization_id, id),
  check ((kind = 'transfer') = (destination_id is not null) and destination_id is distinct from warehouse_id),
  check (kind <> 'count' or (reason is not null and reason ~ '[^[:space:]]')),
  check (case kind
    when 'receipt' then physical_delta = quantity and reserved_delta = 0
    when 'count' then physical_delta > '-Infinity'::numeric and physical_delta <= quantity and reserved_delta = 0
    when 'reserve' then physical_delta = 0 and reserved_delta between 0 and quantity
    when 'release' then physical_delta = 0 and reserved_delta = -quantity
    else physical_delta = -quantity and reserved_delta = 0
  end)
);

create index stock_events_source_idx on public.stock_events (organization_id, warehouse_id, variant_id);
create index stock_events_destination_idx on public.stock_events (organization_id, destination_id, variant_id)
  where destination_id is not null;
create index stock_events_variant_idx on public.stock_events (organization_id, variant_id);
create index stock_events_creator_idx on public.stock_events (created_by);

alter table public.stock_events enable row level security;
revoke all on public.stock_events from public, anon, authenticated;
grant select on public.stock_events to authenticated;
create policy stock_events_read_owner on public.stock_events
  for select to authenticated using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

create function public.post_stock_event(
  p_organization_id uuid, p_request_id uuid, p_warehouse_id uuid, p_variant_id uuid,
  p_kind text, p_quantity numeric, p_reference text,
  p_destination_id uuid default null, p_reason text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  prior public.stock_events%rowtype;
  product_unit text;
  physical numeric;
  reserved numeric;
  reference_reserved numeric;
  physical_change numeric := 0;
  reserved_change numeric := 0;
  event_id uuid;
begin
  perform 1 from public.memberships m
    where m.organization_id = p_organization_id and m.user_id = actor
      and m.active and 'owner' = any(m.roles)
    for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;

  -- A fixed repeatable-read snapshot can miss events committed while waiting.
  if current_setting('transaction_isolation') = 'repeatable read' then
    raise exception 'Stok işlemi READ COMMITTED veya SERIALIZABLE gerektirir.' using errcode = '25000';
  end if;

  -- One lock per variant covers both sides of a transfer, including reverse transfers.
  perform 1 from public.variants v
    where v.organization_id = p_organization_id and v.id = p_variant_id
    for no key update;
  if not found then
    raise exception 'Varyant bulunamadı.' using errcode = '22023';
  end if;

  select * into prior from public.stock_events
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.warehouse_id, prior.variant_id, prior.kind, prior.quantity, prior.reference,
        prior.destination_id, prior.reason) is distinct from
       (p_warehouse_id, p_variant_id, p_kind, p_quantity, p_reference, p_destination_id, p_reason) then
      raise exception 'Aynı istek anahtarı farklı içerikle kullanılamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select p.unit into product_unit from public.variants v
    join public.products p on (p.organization_id, p.id) = (v.organization_id, v.product_id)
    where v.organization_id = p_organization_id and v.id = p_variant_id and p.active
    for share of p;
  if not found then
    raise exception 'Aktif ürün gerekli.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity < 0 or p_quantity >= 'Infinity'::numeric
     or (p_quantity = 0 and p_kind <> 'count')
     or p_quantity <> trunc(p_quantity, case when product_unit in ('adet','panel','paket') then 0 else 3 end) then
    raise exception 'Birim için geçersiz stok miktarı.' using errcode = '22023';
  end if;

  -- Incoming transfers contribute only physical stock, never source reservations.
  select coalesce(sum(case when warehouse_id = p_warehouse_id then physical_delta else quantity end), 0),
         coalesce(sum(reserved_delta), 0),
         coalesce(sum(reserved_delta) filter (where reference = p_reference), 0)
    into physical, reserved, reference_reserved
    from public.stock_events
    where organization_id = p_organization_id and variant_id = p_variant_id
      and (warehouse_id = p_warehouse_id or destination_id = p_warehouse_id);

  case p_kind
    when 'receipt' then physical_change := p_quantity;
    when 'issue', 'transfer' then physical_change := -p_quantity;
    when 'count' then physical_change := p_quantity - physical;
    when 'reserve' then reserved_change := least(p_quantity, physical - reserved);
    when 'release' then
      if p_quantity > reference_reserved then
        raise exception 'Bu referans için ayrılan miktar yetersiz.' using errcode = '22023';
      end if;
      reserved_change := -p_quantity;
    else raise exception 'Geçersiz stok işlem türü.' using errcode = '22023';
  end case;
  if physical + physical_change < reserved + reserved_change then
    raise exception 'Serbest stok yetersiz.' using errcode = '22023';
  end if;

  insert into public.stock_events (
    organization_id, request_id, warehouse_id, variant_id, kind, quantity, reference,
    destination_id, reason, physical_delta, reserved_delta, created_by
  ) values (
    p_organization_id, p_request_id, p_warehouse_id, p_variant_id, p_kind, p_quantity,
    p_reference, p_destination_id, p_reason, physical_change, reserved_change, actor
  ) returning id into event_id;
  return event_id;
end;
$$;

revoke all on function public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text) from public, anon, authenticated;
grant execute on function public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text) to authenticated;
