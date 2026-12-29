-- Sprint 11: isolated YT-02, UR-04 and UR-05 acceptance.
begin;
do $tasks$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  alice uuid := gen_random_uuid();
  bob uuid := gen_random_uuid();
  disabled uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  customer uuid := gen_random_uuid();
  wh uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  product uuid;
  material uuid := gen_random_uuid();
  desk uuid := gen_random_uuid();
  sale uuid;
  line_id uuid;
  first_batch uuid;
  second_batch uuid;
  cutting uuid;
  packing uuid;
  extra uuid;
  actor uuid;
  signature text;
  start_key uuid := gen_random_uuid();
  good_key uuid := gen_random_uuid();
  start_id uuid;
  good_id uuid;
  bad record;
  owner_claims text := jsonb_build_object('role','authenticated','sub',boss)::text;
  alice_claims text := jsonb_build_object('role','authenticated','sub',alice)::text;
  bob_claims text := jsonb_build_object('role','authenticated','sub',bob)::text;
begin
  insert into auth.users(id) values(boss),(alice),(bob),(disabled),(outsider);
  insert into public.organizations(id,name) values(org,'Tasks'),(other_org,'Other');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,boss,array['owner'],true),(org,alice,array['worker'],true),(org,bob,array['worker'],true),
    (org,disabled,array['worker'],false),(other_org,outsider,array['worker'],true);
  insert into public.branches(id,organization_id,name) values(branch,org,'Main');
  insert into public.warehouses(id,organization_id,branch_id,name) values(wh,org,branch,'Main');
  insert into public.parties(id,organization_id,kind,code,name) values(customer,org,'customer','C','Buyer');
  insert into public.products(organization_id,code,name,kind,unit,purchase_price)
    values(org,'P','Board','raw','panel',30) returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label) values(material,org,product,'P','Board');
  insert into public.products(organization_id,code,name,kind,unit)
    values(org,'D','Desk','finished','adet') returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label) values(desk,org,product,'D','Desk');

  set local role anon;
  foreach signature in array array['public.list_work_team(uuid)','public.list_tasks(uuid)',
    'public.assign_task(uuid,uuid,uuid)','public.log_task(uuid,uuid,uuid,text,integer,text)'] loop
    if has_function_privilege(current_user,signature,'execute') then raise exception 'Anonymous access: %',signature; end if;
  end loop;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.post_stock_event(org,gen_random_uuid(),wh,material,'receipt',10,'Seed');
  perform public.save_production_version(org,desk,'bom',jsonb_build_object('cuts','[]'::jsonb,
    'lines',jsonb_build_array(jsonb_build_object('componentId',material,'quantityPerUnit',1))));
  perform public.save_production_version(org,desk,'route','{"steps":["Cut","Pack"]}');
  sale := public.approve_sales_order(org,gen_random_uuid(),customer,wh,'Street',current_date+5,
    jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',10,'unitPrice',200)));
  select id into strict line_id from public.order_lines where order_id=sale;
  first_batch := public.start_batch(org,gen_random_uuid(),line_id,8);
  second_batch := public.start_batch(org,gen_random_uuid(),line_id,2);
  select id into strict cutting from public.work_orders where batch_id=first_batch and position=1;
  select id into strict packing from public.work_orders where batch_id=first_batch and position=2;
  select id into strict extra from public.work_orders where batch_id=second_batch and position=1;

  if (select count(*) from public.list_work_team(org)) <> 2
    or (select count(distinct user_id) from public.list_work_team(org) where user_id in (alice,bob)) <> 2
    or (select count(*) from public.list_tasks(org)) <> 4 then raise exception 'Owner team or tasks'; end if;
  foreach actor in array array[boss,disabled,outsider] loop
    begin
      perform public.assign_task(org,cutting,actor);
      raise exception 'Invalid assignee %',actor;
    exception when insufficient_privilege or invalid_parameter_value or foreign_key_violation then null;
    end;
  end loop;
  perform public.assign_task(org,cutting,alice);
  perform public.assign_task(org,extra,alice);
  perform public.assign_task(org,packing,bob);
  begin
    perform public.report_work(org,gen_random_uuid(),cutting,'good',1);
    raise exception 'Owner bypassed assignment';
  exception when insufficient_privilege or invalid_parameter_value or check_violation then null;
  end;

  -- YT-02: seed real costs, orders and movements before checking visibility.
  perform set_config('request.jwt.claims',bob_claims,true);
  if exists(select from public.products) or exists(select from public.orders)
    or exists(select from public.order_lines) or exists(select from public.stock_events)
    or (select count(*) from public.list_tasks(org)) <> 1
    or not exists(select from public.list_tasks(org) where work_id=packing and worker_id=bob and started=0)
    then raise exception 'Worker data isolation'; end if;
  begin
    if exists(select from public.list_work_team(org)) then raise exception 'Worker sees team'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assign_task(org,cutting,bob);
    raise exception 'Worker reassigned task';
  exception when insufficient_privilege then null;
  end;
  foreach actor in array array[bob,disabled,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    begin
      if exists(select from public.list_tasks(org) where work_id=cutting) then raise exception 'Foreign task visible'; end if;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.log_task(org,gen_random_uuid(),cutting,'begin',0,null);
      raise exception 'Foreign task started';
    exception when insufficient_privilege or invalid_parameter_value then null;
    end;
  end loop;
  perform set_config('request.jwt.claims',bob_claims,true);
  begin
    perform public.log_task(org,gen_random_uuid(),packing,'begin',0,null);
    raise exception 'Started with no upstream quantity';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform set_config('request.jwt.claims',alice_claims,true);
  if (select count(*) from public.list_tasks(org)) <> 2
    or exists(select from public.list_tasks(org) where worker_id is distinct from alice) then
    raise exception 'Worker sees incorrect assignment set';
  end if;
  begin
    perform public.log_task(org,gen_random_uuid(),cutting,'good',1,null);
    raise exception 'Reported before begin';
  exception when invalid_parameter_value or check_violation then null;
  end;
  start_id := public.log_task(org,start_key,cutting,'begin',0,null);
  if start_id is null or public.log_task(org,start_key,cutting,'begin',0,null) is distinct from start_id then
    raise exception 'Timer replay mismatch';
  end if;
  for bad in select * from (values
    (extra,'begin',0,null::text),(cutting,'begin',0,null),(cutting,'resume',0,null),
    (cutting,'issue',0,' '),(cutting,'good',0,null),(cutting,'scrap',-1,'Broken')
  ) as f(work,action,n,note) loop
    begin
      perform public.log_task(org,gen_random_uuid(),bad.work,bad.action,bad.n,bad.note);
      raise exception 'Invalid action accepted: %',bad.action;
    exception when invalid_parameter_value or check_violation or unique_violation then null;
    end;
  end loop;
  perform public.log_task(org,gen_random_uuid(),cutting,'issue',0,'Loose blade');
  perform public.log_task(org,gen_random_uuid(),cutting,'pause',0,null);
  begin
    perform public.log_task(org,gen_random_uuid(),cutting,'good',1,null);
    raise exception 'Reported during pause';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.log_task(org,gen_random_uuid(),cutting,'resume',0,null);
  good_id := public.log_task(org,good_key,cutting,'good',6,null);
  if good_id is null or public.log_task(org,good_key,cutting,'good',6,null) is distinct from good_id then
    raise exception 'Good replay mismatch';
  end if;
  begin
    perform public.log_task(org,good_key,cutting,'good',1,null);
    raise exception 'Changed replay accepted';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  perform public.log_task(org,gen_random_uuid(),cutting,'scrap',1,'Broken');
  perform public.log_task(org,gen_random_uuid(),cutting,'rework',1,'Sand');
  foreach signature in array array['good','scrap','rework'] loop
    begin
      perform public.log_task(org,gen_random_uuid(),cutting,signature,1,'Overflow');
      raise exception 'Combined limit bypass: %',signature;
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  perform public.log_task(org,gen_random_uuid(),cutting,'finish',0,null);
  perform public.log_task(org,gen_random_uuid(),extra,'begin',0,null);
  perform public.log_task(org,gen_random_uuid(),extra,'finish',0,null);

  -- UR-04: six good, one scrap, one rework. Only six may move downstream.
  perform set_config('request.jwt.claims',owner_claims,true);
  if not exists(select from public.list_tasks(org) where work_id=cutting and worker_id=alice
      and target=8 and started=8 and good=6 and scrap=1 and rework=1 and issue='Loose blade')
    or (select count(*) from public.work_events where work_order_id=cutting and kind='good') <> 1
    or not exists(select from public.work_events where work_order_id=cutting and kind='good' and quantity=6)
    then raise exception 'Worker history or good event mismatch'; end if;
  begin
    perform public.report_work(org,gen_random_uuid(),packing,'start',7);
    raise exception 'Scrap or rework transferred';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.report_work(org,gen_random_uuid(),packing,'start',6);
  begin
    perform public.report_work(org,gen_random_uuid(),packing,'good',1);
    raise exception 'Owner bypass on downstream work';
  exception when insufficient_privilege or invalid_parameter_value or check_violation then null;
  end;
  perform set_config('request.jwt.claims',bob_claims,true);
  if not exists(select from public.list_tasks(org) where work_id=packing and started=6 and good=0) then
    raise exception 'Downstream start mismatch';
  end if;
  begin
    perform public.log_task(org,good_key,cutting,'good',6,null);
    raise exception 'Unauthorized replay';
  exception when insufficient_privilege or invalid_parameter_value then null;
  end;
  perform public.log_task(org,gen_random_uuid(),packing,'begin',0,null);
  perform public.log_task(org,gen_random_uuid(),packing,'good',2,null);
  perform public.log_task(org,gen_random_uuid(),packing,'finish',0,null);
  begin
    perform public.log_task(org,gen_random_uuid(),packing,'good',1,null);
    raise exception 'Reported after finish';
  exception when invalid_parameter_value or check_violation then null;
  end;
end;
$tasks$;
rollback;
