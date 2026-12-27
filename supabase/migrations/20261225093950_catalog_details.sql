alter table public.products
  add column category text,
  add column purchase_price numeric(14,2) check (purchase_price >= 0 and purchase_price < 'Infinity'::numeric),
  add column sale_price numeric(14,2) check (sale_price >= 0 and sale_price < 'Infinity'::numeric),
  add column min_stock numeric(14,3) check (
    min_stock >= 0 and min_stock < 'Infinity'::numeric
    and (unit not in ('adet','paket','panel') or min_stock = trunc(min_stock))
  ),
  add column photo text check (
    length(photo) <= 100000
    and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
    and (length(photo) - 23) % 4 = 0
  ),
  add column active boolean not null default true;

-- Both creation paths insert here. Hold the product lock until the kit commits.
create function public.check_active_kit_component()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.variants v
    join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = new.organization_id and v.id = new.component_variant_id
      and p.active and p.kind <> 'kit'
    for share of p;
  if not found then
    raise exception 'Takım parçası aktif bir ürün olmalıdır.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.check_active_kit_component() from public, anon, authenticated;
create trigger kit_component_active
  before insert or update of organization_id, component_variant_id on public.kit_components
  for each row execute function public.check_active_kit_component();

create function public.update_catalog_item(
  p_organization_id uuid, p_product_id uuid, p_name text, p_details jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  field text;
  amount numeric;
begin
  perform 1 from public.memberships m
    where m.organization_id = p_organization_id and m.user_id = auth.uid()
      and m.active and 'owner' = any(m.roles)
    for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_details) is distinct from 'object'
     or p_details - array['category','purchase_price','sale_price','min_stock','photo','active'] <> '{}'::jsonb
     or jsonb_typeof(p_details->'active') <> 'boolean'
     or jsonb_typeof(p_details->'category') not in ('string','null')
     or jsonb_typeof(p_details->'photo') not in ('string','null') then
    raise exception 'Ürün detayları geçersiz.' using errcode = '22023';
  end if;

  -- Check before numeric column coercion can round negative or fractional inputs.
  foreach field in array array['purchase_price','sale_price','min_stock'] loop
    if jsonb_typeof(p_details->field) not in ('number','null') then
      raise exception 'Sayısal değer gerekli: %', field using errcode = '22023';
    end if;
    amount := (p_details->>field)::numeric;
    if amount < 0 or amount <> round(amount, case when field = 'min_stock' then 3 else 2 end) then
      raise exception 'Geçersiz değer veya ondalık basamak: %', field using errcode = '22023';
    end if;
  end loop;

  update public.products set
    name = btrim(p_name),
    category = case when p_details ? 'category' then p_details->>'category' else category end,
    purchase_price = case when p_details ? 'purchase_price' then (p_details->>'purchase_price')::numeric else purchase_price end,
    sale_price = case when p_details ? 'sale_price' then (p_details->>'sale_price')::numeric else sale_price end,
    min_stock = case when p_details ? 'min_stock' then (p_details->>'min_stock')::numeric else min_stock end,
    photo = case when p_details ? 'photo' then p_details->>'photo' else photo end,
    active = coalesce((p_details->>'active')::boolean, active)
  where organization_id = p_organization_id and id = p_product_id;
  if not found then
    raise exception 'Ürün bulunamadı.' using errcode = 'P0002';
  end if;
  return p_product_id;
end;
$$;

create function public.create_catalog_item(
  p_organization_id uuid, p_code text, p_name text, p_kind text, p_unit text,
  p_variants jsonb, p_details jsonb
) returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  product_id uuid;
begin
  product_id := public.create_catalog_product(p_organization_id, p_code, p_name, p_kind, p_unit, p_variants);
  return public.update_catalog_item(p_organization_id, product_id, p_name, p_details);
end;
$$;

revoke all on function public.update_catalog_item(uuid,uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.create_catalog_item(uuid,text,text,text,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.update_catalog_item(uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.create_catalog_item(uuid,text,text,text,text,jsonb,jsonb) to authenticated;
