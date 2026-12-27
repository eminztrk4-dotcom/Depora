create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  code text not null check (code ~ '[^[:space:]]'),
  name text not null check (name ~ '[^[:space:]]'),
  kind text not null check (kind in ('raw','semi','finished','kit')),
  unit text not null check (unit in ('adet','panel','paket','kg','m','m2')),
  unique (organization_id, id)
);

create table public.variants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  sku text not null check (sku ~ '[^[:space:]]'),
  label text not null check (label ~ '[^[:space:]]'),
  attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object'),
  unique (organization_id, id),
  foreign key (organization_id, product_id) references public.products(organization_id, id)
);

create unique index products_organization_code_key on public.products
  (organization_id, lower(translate(btrim(code, E' \t\n\r\f\013'), 'IİÇĞÖŞÜ', 'ıiçğöşü')));
create unique index variants_organization_sku_key on public.variants
  (organization_id, lower(translate(btrim(sku, E' \t\n\r\f\013'), 'IİÇĞÖŞÜ', 'ıiçğöşü')));
create index variants_product_idx on public.variants (organization_id, product_id);

create table public.kit_components (
  organization_id uuid not null,
  kit_variant_id uuid not null,
  component_variant_id uuid not null,
  quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
  primary key (organization_id, kit_variant_id, component_variant_id),
  check (kit_variant_id <> component_variant_id),
  foreign key (organization_id, kit_variant_id) references public.variants(organization_id, id),
  foreign key (organization_id, component_variant_id) references public.variants(organization_id, id)
);

create index kit_components_part_idx on public.kit_components (organization_id, component_variant_id);

revoke all on public.products, public.variants, public.kit_components from public, anon, authenticated;
grant select on public.products, public.variants, public.kit_components to authenticated;

alter table public.products enable row level security;
create policy products_read_owner on public.products
  for select to authenticated using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

alter table public.variants enable row level security;
create policy variants_read_owner on public.variants
  for select to authenticated using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

alter table public.kit_components enable row level security;
create policy kit_components_read_owner on public.kit_components
  for select to authenticated using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

create function public.create_catalog_product(
  p_organization_id uuid, p_code text, p_name text, p_kind text, p_unit text, p_variants jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_product uuid;
  new_variant uuid;
  variant jsonb;
  parts jsonb;
  part jsonb;
  part_id uuid;
  part_unit text;
  amount numeric;
begin
  perform 1 from public.memberships m
  where m.organization_id = p_organization_id and m.user_id = auth.uid()
    and m.active and 'owner' = any(m.roles)
  for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_variants) is distinct from 'array' or p_variants = '[]'::jsonb then
    raise exception 'En az bir varyant gerekli.' using errcode = '22023';
  end if;

  insert into public.products (organization_id, code, name, kind, unit)
  values (p_organization_id, btrim(p_code), btrim(p_name), p_kind, p_unit)
  returning id into new_product;

  for variant in select value from jsonb_array_elements(p_variants) loop
    parts := coalesce(variant->'components', '[]'::jsonb);
    if jsonb_typeof(variant->'sku') is distinct from 'string'
       or jsonb_typeof(variant->'label') is distinct from 'string'
       or jsonb_typeof(parts) <> 'array'
       or (p_kind = 'kit') <> (parts <> '[]'::jsonb) then
      raise exception 'Varyant veya takım içeriği geçersiz.' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_each(variant->'attributes') where jsonb_typeof(value) <> 'string') then
      raise exception 'Varyant özellikleri metin olmalıdır.' using errcode = '22023';
    end if;

    insert into public.variants (organization_id, product_id, sku, label, attributes)
    values (p_organization_id, new_product, btrim(variant->>'sku'), btrim(variant->>'label'),
            coalesce(variant->'attributes', '{}'::jsonb))
    returning id into new_variant;

    for part in select value from jsonb_array_elements(parts) loop
      if jsonb_typeof(part->'quantity') is distinct from 'number' then
        raise exception 'Parça miktarı sayı olmalıdır.' using errcode = '22023';
      end if;
      part_id := (part->>'component_variant_id')::uuid;
      amount := (part->>'quantity')::numeric;
      select p.unit into part_unit from public.variants v
      join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
      where v.organization_id = p_organization_id and v.id = part_id and p.kind <> 'kit';

      if not found or (part_unit in ('adet','panel','paket') and amount <> trunc(amount)) then
        raise exception 'Takım parçası veya miktarı geçersiz.' using errcode = '22023';
      end if;
      insert into public.kit_components (organization_id, kit_variant_id, component_variant_id, quantity)
      values (p_organization_id, new_variant, part_id, amount);
    end loop;
  end loop;
  return new_product;
end;
$$;

revoke all on function public.create_catalog_product(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_catalog_product(uuid,text,text,text,text,jsonb) to authenticated;
