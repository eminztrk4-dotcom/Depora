-- Sprint 06: independent production history and access checks.
begin;
do $test$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  actor uuid;
  fixture record;
  product uuid;
  ids jsonb;
  parent uuid;
  sub_a uuid;
  sub_b uuid;
  sub_c uuid;
  first_parent uuid;
  next_parent uuid;
  first_child uuid;
  next_child uuid;
  route_id uuid;
  old_route jsonb := '{"steps":["Cut","Pack"]}';
  cuts jsonb := '[{"name":"Top","width":600,"length":900,"thickness":18,"quantity":1,"material":"Oak","edges":"","workOrder":""}]';
  bom jsonb;
  raw_bom jsonb;
  invalid record;
  before_count int;
begin
  insert into auth.users(id) values(owner_id),(outsider),(worker_id),(inactive_id);
  insert into public.organizations(id,name) values(org,'Production A'),(other_org,'Production B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_id,array['owner'],true),(other_org,outsider,array['owner'],true),
    (org,worker_id,array['worker'],true),(org,inactive_id,array['owner'],false);

  for fixture in select * from (values
    (org,'table','finished','adet'),(org,'a','semi','adet'),(org,'b','semi','adet'),
    (org,'c','semi','adet'),(org,'off','semi','adet'),(org,'kit','kit','adet'),
    (org,'panel','raw','panel'),(org,'pack','raw','paket'),(org,'glue','raw','kg'),
    (other_org,'foreign','semi','adet')
  ) as f(tenant,code,kind,unit) loop
    insert into public.products(organization_id,code,name,kind,unit,active)
      values(fixture.tenant,fixture.code,fixture.code,fixture.kind,fixture.unit,fixture.code <> 'off')
      returning id into product;
    insert into public.variants(organization_id,product_id,sku,label)
      values(fixture.tenant,product,fixture.code,fixture.code);
  end loop;
  select jsonb_object_agg(sku,id) into ids from public.variants where organization_id in (org,other_org);
  parent := (ids->>'table')::uuid;
  sub_a := (ids->>'a')::uuid;
  sub_b := (ids->>'b')::uuid;
  sub_c := (ids->>'c')::uuid;
  bom := jsonb_build_object('lines',jsonb_build_array(
    jsonb_build_object('componentId',sub_a,'quantityPerUnit',2)),'cuts',cuts);
  raw_bom := jsonb_build_object('lines',jsonb_build_array(
    jsonb_build_object('componentId',ids->'glue','quantityPerUnit',0.25)),'cuts','[]'::jsonb);

  set local role anon;
  if has_function_privilege(current_user,'public.save_production_version(uuid,uuid,text,jsonb)','execute')
    or has_any_column_privilege(current_user,'public.production_versions','SELECT,INSERT,UPDATE')
    or has_table_privilege(current_user,'public.production_versions','DELETE') then
    raise exception 'Anonymous production access';
  end if;
  reset role;
  set local role authenticated;
  if has_any_column_privilege(current_user,'public.production_versions','INSERT,UPDATE')
    or has_table_privilege(current_user,'public.production_versions','DELETE') then
    raise exception 'History directly writable';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true);

  first_parent := public.save_production_version(org,parent,'bom',bom);
  route_id := public.save_production_version(org,parent,'route',old_route);
  first_child := public.save_production_version(org,sub_a,'bom',raw_bom);
  next_parent := public.save_production_version(org,parent,'bom',bom);
  next_child := public.save_production_version(org,sub_a,'bom',
    jsonb_set(raw_bom,'{lines,0,quantityPerUnit}','0.5'));
  perform public.save_production_version(org,parent,'route','{"steps":["Sand"]}');
  if not exists(select from public.production_versions where id=first_parent and variant_id=parent
    and kind='bom' and version=1 and payload->'cuts'=cuts and payload#>'{lines,0,childVersionId}'='null'::jsonb)
    or not exists(select from public.production_versions where id=next_parent and version=2
      and payload#>>'{lines,0,childVersionId}'=first_child::text)
    or not exists(select from public.production_versions where id=first_child and version=1
      and payload#>'{lines,0,quantityPerUnit}'='0.25'::jsonb)
    or not exists(select from public.production_versions where id=next_child and version=2)
    or not exists(select from public.production_versions where id=route_id and kind='route' and version=1 and payload=old_route)
    or not exists(select from public.production_versions where variant_id=parent and kind='route'
      and version=2 and payload->'steps'='["Sand"]'::jsonb) then
    raise exception 'Immutable BOM, route or pinned child history mismatch';
  end if;
  next_parent := public.save_production_version(org,parent,'bom',bom);
  if not exists(select from public.production_versions where id=next_parent and version=3
    and payload#>>'{lines,0,childVersionId}'=next_child::text) then
    raise exception 'New parent did not pin latest child BOM';
  end if;
  -- B -> A, C -> B. A -> C must fail even though A has earlier snapshots.
  perform public.save_production_version(org,sub_b,'bom',bom);
  perform public.save_production_version(org,sub_c,'bom',jsonb_set(bom,'{lines,0,componentId}',ids->'b'));
  select count(*) into before_count from public.production_versions;
  for invalid in
    select * from (values
      ('cycle',sub_a,'bom',jsonb_set(bom,'{lines,0,componentId}',ids->'c')),
      ('self',sub_a,'bom',bom),
      ('duplicate',parent,'bom',jsonb_set(bom,'{lines}',(bom->'lines') || (bom->'lines'))),
      ('zero',parent,'bom',jsonb_set(bom,'{lines,0,quantityPerUnit}','0')),
      ('negative',parent,'bom',jsonb_set(raw_bom,'{lines,0,quantityPerUnit}','-1')),
      ('width',parent,'bom',jsonb_set(bom,'{cuts,0,width}','0')),
      ('blank step',parent,'route','{"steps":[" "]}'),
      ('empty route',parent,'route','{"steps":[]}'),
      ('kind',parent,'unknown',old_route)
    ) as cases(reason,target,k,data)
    union all select 'target ' || s,(ids->>s)::uuid,'route',old_route
      from unnest(array['off','foreign','glue','kit']) as t(s)
    union all select 'component ' || s,sub_b,'bom',jsonb_set(bom,'{lines,0,componentId}',ids->s)
      from unnest(array['off','foreign','table','kit']) as t(s)
    union all select 'fraction ' || s,parent,'bom',jsonb_set(raw_bom,'{lines,0,componentId}',ids->s)
      from unnest(array['a','panel','pack']) as t(s)
  loop
    begin
      perform public.save_production_version(org,invalid.target,invalid.k,invalid.data);
      raise exception 'Accepted invalid case: %',invalid.reason;
    exception when invalid_parameter_value or check_violation or insufficient_privilege
      or foreign_key_violation or no_data_found then null;
    end;
  end loop;
  if (select count(*) from public.production_versions) <> before_count then
    raise exception 'Rejected request changed history';
  end if;

  -- Replacing B -> A removes the cycle, even though old B still references A.
  perform public.save_production_version(org,sub_b,'bom',raw_bom);
  perform public.save_production_version(org,sub_a,'bom',jsonb_set(bom,'{lines,0,componentId}',ids->'c'));
  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.production_versions where organization_id=org) then
      raise exception 'Unauthorized history read by %',actor;
    end if;
    begin
      perform public.save_production_version(org,parent,'route',old_route);
      raise exception 'Unauthorized history write by %',actor;
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$test$;
rollback;
