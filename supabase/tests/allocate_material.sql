-- Sprint 15. Unassigned material, outstanding purchases and actual production.
begin;
do $allocation$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  worker uuid := gen_random_uuid();
  inactive uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  supplier uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  wh uuid := gen_random_uuid();
  wh2 uuid := gen_random_uuid();
  desk uuid := gen_random_uuid();
  panel uuid := gen_random_uuid();
  spare uuid := gen_random_uuid();
  product uuid;
  sale uuid;
  line_id uuid;
  linked uuid;
  independent uuid;
  token uuid := gen_random_uuid();
  allocation uuid;
  actor uuid;
  bad record;
  before_count bigint;
  owner_claims text := jsonb_build_object('role','authenticated','sub',boss)::text;
begin
  insert into auth.users(id) values(boss),(worker),(inactive),(outsider);
  insert into public.organizations(id,name) values(org,'Allocation A'),(other_org,'Allocation B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,boss,array['owner'],true),(org,worker,array['worker'],true),
    (org,inactive,array['owner'],false),(other_org,outsider,array['owner'],true);
  insert into public.branches(id,organization_id,name) values(branch,org,'Main');
  insert into public.warehouses(id,organization_id,branch_id,name)
    values(wh,org,branch,'Production'),(wh2,org,branch,'Other');
  insert into public.parties(id,organization_id,kind,code,name) values
    (buyer,org,'customer','C','Buyer'),(supplier,org,'supplier','S','Supplier');
  insert into public.products(organization_id,code,name,kind,unit)
    values(org,'P','Panels','raw','panel') returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label)
    values(panel,org,product,'P1','Oak'),(spare,org,product,'P2','Pine');
  insert into public.products(organization_id,code,name,kind,unit)
    values(org,'D','Desk','finished','adet') returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label) values(desk,org,product,'D','Desk');

  if has_function_privilege('anon','public.allocate_material(uuid,uuid,uuid,uuid,numeric)','execute') then
    raise exception 'Anonymous allocation permitted';
  end if;
  set local role authenticated;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.post_stock_event(org,gen_random_uuid(),wh,panel,'receipt',2,'Initial');
  perform public.post_stock_event(org,gen_random_uuid(),wh2,panel,'receipt',10,'Other warehouse');
  perform public.post_stock_event(org,gen_random_uuid(),wh,spare,'receipt',10,'Other variant');
  perform public.save_production_version(org,desk,'bom',jsonb_build_object('cuts','[]'::jsonb,
    'lines',jsonb_build_array(jsonb_build_object('componentId',panel,'quantityPerUnit',1))));
  perform public.save_production_version(org,desk,'route','{"steps":["Cut"]}');
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',current_date+10,
    jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',12,'unitPrice',200)));
  select id into strict line_id from public.order_lines where order_id=sale;
  linked := public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,4,10,'TRY',current_date+2,line_id);
  independent := public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,8,10,'TRY',current_date+1);
  begin
    perform public.allocate_material(org,gen_random_uuid(),line_id,panel,1);
    raise exception 'Used reserved, in-transit or other warehouse stock';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.receive_purchase(org,gen_random_uuid(),independent,8);
  select count(*) into before_count from public.stock_events;
  begin
    perform public.start_batch(org,gen_random_uuid(),line_id,8);
    raise exception 'Unassigned stock consumed before allocation';
  exception when invalid_parameter_value or check_violation then null;
  end;

  foreach actor in array array[worker,inactive,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    begin
      perform public.allocate_material(org,gen_random_uuid(),line_id,panel,1);
      raise exception 'Unauthorized allocation by %',actor;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.allocate_material(other_org,gen_random_uuid(),line_id,panel,1);
    raise exception 'Foreign owner used another tenant line';
  exception when insufficient_privilege or invalid_parameter_value or no_data_found then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  -- 12 needed - 2 reserved - 4 committed = 6 eligible, even with 8 free.
  for bad in select * from (values(spare,1),(panel,0),(panel,-1),(panel,1.5),(panel,7)) as f(v,n) loop
    begin
      perform public.allocate_material(org,gen_random_uuid(),line_id,bad.v,bad.n);
      raise exception 'Invalid allocation accepted: % / %',bad.v,bad.n;
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  allocation := public.allocate_material(org,token,line_id,panel,6);
  if allocation is null or public.allocate_material(org,token,line_id,panel,6) is distinct from allocation
    or (select count(*) from public.stock_events) <> before_count+1
    or not exists(select from public.stock_events where order_line_id=line_id and warehouse_id=wh
      and variant_id=panel and kind='reserve' and reserved_delta=6 and physical_delta=0
      and reference='order-line:' || line_id) then raise exception 'Allocation or replay mismatch'; end if;
  begin
    perform public.allocate_material(org,token,line_id,panel,5);
    raise exception 'Changed allocation replay accepted';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  begin
    perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,10,'TRY',current_date+3,line_id);
    raise exception 'Already allocated demand purchased twice';
  exception when invalid_parameter_value or check_violation then null;
  end;

  perform public.start_batch(org,gen_random_uuid(),line_id,8);
  perform public.receive_purchase(org,gen_random_uuid(),linked,4);
  perform public.start_batch(org,gen_random_uuid(),line_id,4);
  if public.allocate_material(org,token,line_id,panel,6) is distinct from allocation
    or (select sum(quantity) from public.production_batches where order_line_id=line_id) is distinct from 12
    or (select sum(physical_delta) from public.stock_events where warehouse_id=wh and variant_id=panel) is distinct from 2
    or (select sum(reserved_delta) from public.stock_events where warehouse_id=wh and variant_id=panel) is distinct from 0
    then raise exception 'Expected 12 produced starts, 2 free and 0 reserved'; end if;
  begin
    perform public.allocate_material(org,gen_random_uuid(),line_id,panel,1);
    raise exception 'Consumed material reallocated';
  exception when invalid_parameter_value or check_violation then null;
  end;
end;
$allocation$;
rollback;
