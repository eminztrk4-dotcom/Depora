-- Sprint 05. Independent fixtures, no persisted catalog data.
begin;

do $catalog$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  product uuid;
  foreign_part uuid;
  kit_id uuid;
  part uuid;
  actor uuid;
  u text;
  relation_name text;
  variant jsonb := '{"sku":"PART-adet","label":"Oak","attributes":{"color":"oak"},"components":[]}';
  kit jsonb := '{"sku":"SET-1","label":"Set","attributes":{}}';
  parts jsonb := '[]';
  invalid record;
  rejected boolean;
begin
  insert into auth.users(id) values (owner_a),(owner_b),(worker_id),(inactive_id);
  insert into public.organizations(id,name) values (a,'Catalog A'),(b,'Catalog B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (a,owner_a,array['owner'],true), (b,owner_b,array['owner'],true),
    (a,worker_id,array['worker'],true), (a,inactive_id,array['owner'],false);

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',owner_b)::text,true);
  product := public.create_catalog_product(b,'P-adet','Part','finished','adet',jsonb_build_array(variant));
  select id into strict foreign_part from public.variants where product_id = product;
  perform public.create_catalog_product(b,'SET','Set','kit','adet',jsonb_build_array(
    kit || jsonb_build_object('components',jsonb_build_array(
      jsonb_build_object('component_variant_id',foreign_part,'quantity',1)))));

  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',owner_a)::text,true);
  if exists(select from public.products) or exists(select from public.variants)
     or exists(select from public.kit_components) then
    raise exception 'Owner A sees B catalog';
  end if;
  foreach u in array array['adet','panel','paket','kg','m','m2'] loop
    product := public.create_catalog_product(a,'P-' || u,'Part','finished',u,
      jsonb_build_array(variant || jsonb_build_object('sku','PART-' || u)));
    select id into strict part from public.variants
      where product_id = product and organization_id = a and attributes->>'color' = 'oak';
    parts := parts || jsonb_build_object('component_variant_id',part,
      'quantity',case when u in ('adet','panel','paket') then 2 else 1.25 end);
  end loop;
  product := public.create_catalog_product(a,'SET','Set','kit','adet',
    jsonb_build_array(kit || jsonb_build_object('components',parts)));
  select id into strict kit_id from public.variants where product_id = product;
  if (select count(*) from public.kit_components where kit_variant_id = kit_id) <> 6
     or exists (
       select from jsonb_to_recordset(parts) as expected(component_variant_id uuid, quantity numeric)
       where not exists (select from public.kit_components c where c.organization_id = a
         and c.kit_variant_id = kit_id and c.component_variant_id = expected.component_variant_id
         and c.quantity = expected.quantity)
     ) then raise exception 'Kit quantities mismatch'; end if;

  -- Each rejected call must fail, not return null or leave a partial product.
  for invalid in
    select 'fractional ' || v.sku as reason, jsonb_build_array(
      jsonb_build_object('component_variant_id',v.id,'quantity',0.5)) as lines
      from public.variants v join public.products p on p.id = v.product_id where p.unit in ('adet','panel','paket') and p.kind <> 'kit'
    union all select 'empty','[]'::jsonb
    union all select 'duplicate',jsonb_build_array(parts->0,parts->0)
    union all select 'zero',jsonb_build_array(jsonb_set(parts->0,'{quantity}','0'))
    union all select 'negative',jsonb_build_array(jsonb_set(parts->0,'{quantity}','-1'))
    union all select 'nested',jsonb_build_array(jsonb_build_object('component_variant_id',kit_id,'quantity',1))
    union all select 'foreign',jsonb_build_array(parts->0,jsonb_build_object('component_variant_id',foreign_part,'quantity',1))
  loop
    rejected := false;
    begin
      perform public.create_catalog_product(a,'BAD','Invalid','kit','adet',jsonb_build_array(
        kit || jsonb_build_object('sku','BAD-1','components',invalid.lines)));
    exception when raise_exception or integrity_constraint_violation or invalid_parameter_value then
      rejected := true;
    end;
    if not rejected then raise exception 'Accepted invalid kit: %', invalid.reason; end if;
  end loop;

  rejected := false;
  begin
    perform public.create_catalog_product(a,'ATOMIC','Duplicate','finished','adet',jsonb_build_array(
      variant || '{"sku":"FIRST-1"}'::jsonb, variant || '{"sku":"part-ADET"}'::jsonb));
  exception when raise_exception or unique_violation or invalid_parameter_value then
    rejected := true;
  end;
  if not rejected or (select count(*) from public.products) <> 7
     or (select count(*) from public.variants) <> 7 or (select count(*) from public.kit_components) <> 6 then
    raise exception 'Duplicate SKU or partial catalog write';
  end if;

  foreach relation_name in array array['products','variants','kit_components'] loop
    if has_any_column_privilege(current_user,'public.' || relation_name,'INSERT,UPDATE')
       or has_table_privilege(current_user,'public.' || relation_name,'DELETE') then
      raise exception 'Direct DML permitted on %', relation_name;
    end if;
  end loop;
  product := public.create_catalog_product(a,'MULTI','Two colors','finished','adet',
    jsonb_build_array(variant || '{"sku":"COLOR-1"}'::jsonb,
      variant || '{"sku":"COLOR-2","label":"Walnut","attributes":{"color":"walnut"}}'::jsonb));
  if (select count(*) from public.variants where product_id = product) <> 2 then
    raise exception 'Expected two variants for one product';
  end if;
  foreach actor in array array[owner_b,worker_id,inactive_id] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.products where organization_id = a)
       or exists(select from public.variants where organization_id = a)
       or exists(select from public.kit_components where organization_id = a) then
      raise exception 'Unauthorized read by %',actor;
    end if;
    rejected := false;
    begin
      perform public.create_catalog_product(a,'DENIED','Denied','finished','adet',
        jsonb_build_array(variant || '{"sku":"DENIED-1"}'::jsonb));
    exception when insufficient_privilege or raise_exception then rejected := true;
    end;
    if not rejected then raise exception 'Unauthorized creation by %',actor; end if;
  end loop;

  reset role;
  set local role anon;
  if has_function_privilege(current_user,
    'public.create_catalog_product(uuid,text,text,text,text,jsonb)','EXECUTE') then
    raise exception 'Anonymous RPC access';
  end if;
  foreach relation_name in array array['products','variants','kit_components'] loop
    if has_any_column_privilege(current_user,'public.' || relation_name,'SELECT,INSERT,UPDATE')
       or has_table_privilege(current_user,'public.' || relation_name,'DELETE') then
      raise exception 'Anonymous catalog access on %',relation_name;
    end if;
  end loop;
end;
$catalog$;

rollback;
