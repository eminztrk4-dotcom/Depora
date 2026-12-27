create table public.production_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  variant_id uuid not null,
  kind text not null check (kind in ('bom', 'route')),
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  foreign key (organization_id, variant_id) references public.variants(organization_id, id),
  unique (organization_id, variant_id, kind, version)
);

alter table public.production_versions enable row level security;
revoke all on public.production_versions from public, anon, authenticated;
grant select on public.production_versions to authenticated;
create policy production_versions_read_owner on public.production_versions
  for select to authenticated using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

create function public.save_production_version(
  p_organization_id uuid, p_variant_id uuid, p_kind text, p_payload jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  field text;
  component uuid;
  component_kind text;
  component_unit text;
  amount numeric;
  child_id uuid;
  components uuid[] := '{}';
  saved_lines jsonb := '[]';
  next_version integer;
  saved_id uuid;
begin
  perform 1 from public.memberships m
    where m.organization_id = p_organization_id and m.user_id = auth.uid()
      and m.active and 'owner' = any(m.roles)
    for share;
  if not found then
    raise exception 'Firma sahibi yetkisi gerekli.' using errcode = '42501';
  end if;

  -- Serialize graph changes across different targets in the same organization.
  perform 1 from public.organizations where id = p_organization_id for no key update;
  perform 1 from public.variants v
    join public.products p on (p.organization_id, p.id) = (v.organization_id, v.product_id)
    where v.organization_id = p_organization_id and v.id = p_variant_id
      and p.active and p.kind in ('semi', 'finished')
    for share of p;
  if not found then
    raise exception 'Hedef aktif yarı mamul veya mamul olmalıdır.' using errcode = '22023';
  end if;

  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Sürüm içeriği geçersiz.' using errcode = '22023';
  end if;

  if p_kind = 'route' then
    if p_payload - 'steps' <> '{}'::jsonb
       or jsonb_typeof(p_payload->'steps') is distinct from 'array'
       or p_payload->'steps' = '[]'::jsonb then
      raise exception 'En az bir rota adımı gerekli.' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_payload->'steps')
      where jsonb_typeof(value) <> 'string' or (value #>> '{}') !~ '[^[:space:]]'
    ) then
      raise exception 'Rota adımı boş olamaz.' using errcode = '22023';
    end if;
  elsif p_kind = 'bom' then
    if p_payload - array['lines','cuts'] <> '{}'::jsonb
       or jsonb_typeof(p_payload->'lines') is distinct from 'array'
       or p_payload->'lines' = '[]'::jsonb
       or jsonb_typeof(p_payload->'cuts') is distinct from 'array' then
      raise exception 'Reçete satırları ve kesim listesi gerekli.' using errcode = '22023';
    end if;

    for item in select value from jsonb_array_elements(p_payload->'cuts') loop
      foreach field in array array['name','material','edges','workOrder'] loop
        if jsonb_typeof(item->field) is distinct from 'string'
           or (field in ('name','material') and item->>field !~ '[^[:space:]]') then
          raise exception 'Geçersiz kesim alanı: %', field using errcode = '22023';
        end if;
      end loop;
      foreach field in array array['width','length','thickness','quantity'] loop
        if jsonb_typeof(item->field) is distinct from 'number' then
          raise exception 'Sayısal kesim alanı gerekli: %', field using errcode = '22023';
        end if;
        amount := (item->>field)::numeric;
        if amount <= 0 or (field = 'quantity' and amount <> trunc(amount)) then
          raise exception 'Geçersiz kesim ölçüsü veya adedi.' using errcode = '22023';
        end if;
      end loop;
    end loop;

    for item in select value from jsonb_array_elements(p_payload->'lines') loop
      if jsonb_typeof(item->'componentId') is distinct from 'string'
         or jsonb_typeof(item->'quantityPerUnit') is distinct from 'number' then
        raise exception 'Geçersiz reçete satırı.' using errcode = '22023';
      end if;
      component := (item->>'componentId')::uuid;
      amount := (item->>'quantityPerUnit')::numeric;
      if component = any(components) then
        raise exception 'Aynı bileşen tekrarlanamaz.' using errcode = '22023';
      end if;
      select p.kind, p.unit into component_kind, component_unit
        from public.variants v
        join public.products p on (p.organization_id, p.id) = (v.organization_id, v.product_id)
        where v.organization_id = p_organization_id and v.id = component
          and p.active and p.kind in ('raw','semi')
        for share of p;
      if not found or amount <= 0 or
         (component_unit in ('adet','panel','paket') and amount <> trunc(amount)) then
        raise exception 'Geçersiz bileşen veya miktar.' using errcode = '22023';
      end if;

      child_id := null;
      if component_kind = 'semi' then
        select id into child_id from public.production_versions
          where organization_id = p_organization_id and variant_id = component and kind = 'bom'
          order by version desc limit 1;
      end if;
      components := array_append(components, component);
      saved_lines := saved_lines || jsonb_build_object(
        'componentId', component, 'quantityPerUnit', amount, 'childVersionId', child_id
      );
    end loop;

    -- Follow current edges, not the historical childVersionId snapshots.
    if exists (
      with recursive reachable(id) as (
        select unnest(components)
        union
        select (line.value->>'componentId')::uuid
        from reachable r
        cross join lateral (
          select pv.payload from public.production_versions pv
          where pv.organization_id = p_organization_id and pv.variant_id = r.id and pv.kind = 'bom'
          order by pv.version desc limit 1
        ) latest
        cross join lateral jsonb_array_elements(latest.payload->'lines') line
      )
      select 1 from reachable where id = p_variant_id
    ) then
      raise exception 'Reçetede döngü oluşuyor.' using errcode = '22023';
    end if;
    p_payload := jsonb_set(p_payload, '{lines}', saved_lines);
  else
    raise exception 'Geçersiz sürüm türü.' using errcode = '22023';
  end if;

  select coalesce(max(version), 0) + 1 into next_version from public.production_versions
    where organization_id = p_organization_id and variant_id = p_variant_id and kind = p_kind;
  insert into public.production_versions (organization_id, variant_id, kind, version, payload)
    values (p_organization_id, p_variant_id, p_kind, next_version, p_payload)
    returning id into saved_id;
  return saved_id;
end;
$$;

revoke all on function public.save_production_version(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.save_production_version(uuid,uuid,text,jsonb) to authenticated;
