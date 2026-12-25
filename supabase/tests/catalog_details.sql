-- Sprint 05: independent catalog details and lifecycle acceptance.
begin;
do $details$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  actor uuid;
  item uuid;
  part uuid;
  bundle uuid;
  sku_data jsonb := '[{"sku":"OAK","label":"Oak","attributes":{"color":"oak"}}]';
  kit_data jsonb;
  jpg text := 'data:image/jpeg;base64,/9j/2Q==';
  details jsonb := jsonb_build_object('category','Wood','purchase_price',12.34,
    'sale_price',25.67,'min_stock',1.125,'photo',jpg,'active',true);
  cleared jsonb := '{"category":null,"purchase_price":null,"sale_price":null,"min_stock":null,"photo":null,"active":false}';
  bad jsonb;
  u text;
begin
  insert into auth.users(id) values(owner_id),(worker_id),(inactive_id),(outsider);
  insert into public.organizations(id,name) values(org,'Details A'),(other_org,'Details B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_id,array['owner'],true),(org,worker_id,array['worker'],true),
    (org,inactive_id,array['owner'],false),(other_org,outsider,array['owner'],true);

  set local role anon;
  if has_function_privilege(current_user,'public.create_catalog_item(uuid,text,text,text,text,jsonb,jsonb)','execute')
     or has_function_privilege(current_user,'public.update_catalog_item(uuid,uuid,text,jsonb)','execute') then
    raise exception 'Anonymous catalog detail RPC permission';
  end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true);
  item := public.create_catalog_item(org,'P1','Oak','raw','kg',sku_data,details);
  if not exists(select from public.products where id=item and organization_id=org and category='Wood'
    and purchase_price=12.34 and sale_price=25.67 and min_stock=1.125 and photo=jpg and active) then
    raise exception 'Details did not round trip';
  end if;
  select id into strict part from public.variants where product_id=item;
  kit_data := jsonb_build_array(jsonb_build_object('sku','KIT-1','label','Kit','attributes','{}'::jsonb,
    'components',jsonb_build_array(jsonb_build_object('component_variant_id',part,'quantity',1.5))));
  bundle := public.create_catalog_product(org,'K1','Kit','kit','adet',kit_data);
  if not exists(select from public.products where id=bundle and active and category is null
    and purchase_price is null and sale_price is null and min_stock is null and photo is null) then
    raise exception 'Legacy defaults changed';
  end if;

  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    begin
      perform public.create_catalog_item(org,'NO','Denied','raw','kg',
        jsonb_set(sku_data,'{0,sku}','"NO-1"'),details);
      raise exception 'Unauthorized create by %',actor;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.update_catalog_item(org,item,'Denied',details);
      raise exception 'Unauthorized update by %',actor;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.update_catalog_item(other_org,item,'Cross tenant',details);
    raise exception 'Owner of B updated A using B scope';
  exception when insufficient_privilege or no_data_found or invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true);

  foreach bad in array array[
    '{"purchase_price":-1}'::jsonb, '{"sale_price":-1}', '{"min_stock":-1}',
    '{"photo":"https://example.invalid/a.jpg"}', '{"photo":"data:image/png;base64,AAAA"}',
    jsonb_build_object('photo','data:image/jpeg;base64,' || repeat('A',100000))
  ] loop
    begin
      perform public.update_catalog_item(org,item,'Invalid',details || bad);
      raise exception 'Invalid update accepted: %',left(bad::text,60);
    exception when check_violation or invalid_parameter_value then null;
    end;
    begin
      perform public.create_catalog_item(org,'BAD','Invalid','raw','kg',
        jsonb_set(sku_data,'{0,sku}','"BAD-1"'),details || bad);
      raise exception 'Invalid create accepted: %',left(bad::text,60);
    exception when check_violation or invalid_parameter_value then null;
    end;
  end loop;
  foreach u in array array['adet','panel','paket'] loop
    begin
      perform public.create_catalog_item(org,'BAD','Fraction','raw',u,
        jsonb_set(sku_data,'{0,sku}','"BAD-1"'),details);
      raise exception 'Fractional minimum accepted for %',u;
    exception when check_violation or invalid_parameter_value then null;
    end;
  end loop;

  if public.update_catalog_item(org,item,'Retired',cleared) is distinct from item then
    raise exception 'Unexpected updated id';
  end if;
  if not exists(select from public.products where id=item and name='Retired' and not active
    and code='P1' and kind='raw' and unit='kg' and category is null and purchase_price is null
    and sale_price is null and min_stock is null and photo is null) then
    raise exception 'Clear or deactivate failed';
  end if;
  kit_data := jsonb_set(kit_data,'{0,sku}','"KIT-2"');
  begin
    perform public.create_catalog_product(org,'K2','New kit','kit','adet',kit_data);
    raise exception 'Legacy RPC accepted inactive part';
  exception when check_violation or invalid_parameter_value then null;
  end;
  begin
    perform public.create_catalog_item(org,'K2','New kit','kit','adet',kit_data,details || '{"min_stock":0}'::jsonb);
    raise exception 'New RPC accepted inactive part';
  exception when check_violation or invalid_parameter_value then null;
  end;
  if not exists(select from public.kit_components c
    join public.variants k on k.id=c.kit_variant_id
    join public.variants v on v.id=c.component_variant_id
    where k.product_id=bundle and v.id=part and v.product_id=item and v.sku='OAK'
      and v.label='Oak' and v.attributes='{"color":"oak"}'::jsonb and c.quantity=1.5)
    or (select count(*) from public.products) <> 2 or (select count(*) from public.variants) <> 2 then
    raise exception 'Existing kit changed or partial writes remain';
  end if;
  if public.update_catalog_item(org,item,'Restored',details) is distinct from item
    or not exists(select from public.products where id=item) then
    raise exception 'Reactivation failed';
  end if;
  if not exists(select from public.products where id=item and active and min_stock=1.125
    and purchase_price=12.34 and sale_price=25.67 and category='Wood' and photo=jpg) then
    raise exception 'Update did not restore details';
  end if;
  perform public.create_catalog_item(org,'K2','New kit','kit','adet',kit_data,details || '{"min_stock":0}'::jsonb);
end;
$details$;
rollback;
