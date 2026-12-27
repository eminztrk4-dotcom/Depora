-- Sprint 10: two owners, pinned versions, partial production and step limits.
begin;
do $batch$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  supplier uuid := gen_random_uuid();
  wh uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  product uuid;
  ids jsonb;
  desk uuid;
  top_id uuid;
  bolt uuid;
  fixture record;
  actor uuid;
  rel text;
  sale uuid;
  line_id uuid;
  req uuid := gen_random_uuid();
  work_key uuid := gen_random_uuid();
  batch uuid;
  step_one uuid;
  step_two uuid;
  good_id uuid;
  po uuid;
  before_stock bigint;
  child jsonb;
  recipe jsonb;
  route jsonb := '{"steps":["Cut","Pack"]}';
  bad record;
begin
  insert into auth.users(id) values(owner_a),(owner_b),(worker_id),(inactive_id),(outsider);
  insert into public.organizations(id,name) values(org,'Batch A'),(other_org,'Batch B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_a,array['owner'],true),(org,owner_b,array['owner'],true),
    (org,worker_id,array['worker'],true),(org,inactive_id,array['owner'],false),
    (other_org,outsider,array['owner'],true);
  insert into public.branches(id,organization_id,name) values(branch,org,'Main');
  insert into public.warehouses(id,organization_id,branch_id,name) values(wh,org,branch,'Main');
  insert into public.parties(id,organization_id,kind,code,name)
    values(buyer,org,'customer','C','Buyer'),(supplier,org,'supplier','S','Supplier');
  for fixture in select * from (values
    ('desk','finished'),('no-bom','finished'),('no-route','finished'),
    ('top','semi'),('board','raw'),('bolt','raw')
  ) as f(sku,kind) loop
    insert into public.products(organization_id,code,name,kind,unit)
      values(org,fixture.sku,fixture.sku,fixture.kind,'adet') returning id into product;
    insert into public.variants(organization_id,product_id,sku,label)
      values(org,product,fixture.sku,fixture.sku);
  end loop;
  select jsonb_object_agg(sku,id) into ids from public.variants where organization_id=org;
  desk := (ids->>'desk')::uuid;
  top_id := (ids->>'top')::uuid;
  bolt := (ids->>'bolt')::uuid;

  -- Structural lock check. This single-session test cannot exercise contention.
  foreach rel in array array['public.start_batch(uuid,uuid,uuid,integer)',
                             'public.report_work(uuid,uuid,uuid,text,integer)'] loop
    if pg_get_functiondef(rel::regprocedure) !~* 'perform[[:space:]]+public[.]lock_purchase_scope[(]p_organization_id[)]' then
      raise exception 'Missing organization lock in %',rel;
    end if;
  end loop;

  set local role anon;
  if has_function_privilege(current_user,'public.start_batch(uuid,uuid,uuid,integer)','execute')
    or has_function_privilege(current_user,'public.report_work(uuid,uuid,uuid,text,integer)','execute') then
    raise exception 'Anonymous production RPC';
  end if;
  foreach rel in array array['public.production_batches','public.work_orders','public.work_events'] loop
    if has_any_column_privilege(current_user,rel,'SELECT,INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE') then raise exception 'Anonymous access to %',rel; end if;
  end loop;
  reset role;
  set local role authenticated;
  foreach rel in array array['public.production_batches','public.work_orders','public.work_events'] loop
    if has_any_column_privilege(current_user,rel,'INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE,TRUNCATE') then raise exception 'Direct writes to %',rel; end if;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_a)::text,true);
  child := jsonb_build_object('cuts','[]'::jsonb,'lines',jsonb_build_array(
    jsonb_build_object('componentId',ids->'board','quantityPerUnit',2)));
  recipe := jsonb_build_object('cuts','[]'::jsonb,'lines',jsonb_build_array(
    jsonb_build_object('componentId',top_id,'quantityPerUnit',1),
    jsonb_build_object('componentId',bolt,'quantityPerUnit',1)));
  perform public.save_production_version(org,top_id,'bom',child);
  perform public.save_production_version(org,desk,'bom',recipe);
  perform public.save_production_version(org,desk,'route',route);
  for fixture in select * from (values('desk',2),('top',4),('board',28),('bolt',16)) as f(sku,n) loop
    perform public.post_stock_event(org,gen_random_uuid(),wh,(ids->>fixture.sku)::uuid,'receipt',fixture.n,'Seed');
  end loop;
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',current_date+10,
    jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',20,'unitPrice',200)));
  select id into strict line_id from public.order_lines where order_id=sale and allocated=2;
  -- Neither newer versions nor unallocated free bolts may change the order's plan.
  perform public.save_production_version(org,top_id,'bom',jsonb_set(child,'{lines,0,quantityPerUnit}','1'));
  perform public.save_production_version(org,desk,'bom',child);
  perform public.save_production_version(org,desk,'route','{"steps":["Changed"]}');
  perform public.post_stock_event(org,gen_random_uuid(),wh,bolt,'receipt',5,'Unassigned');
  select count(*) into before_stock from public.stock_events;
  for bad in select unnest(array[0,-1,19,17]) as n loop
    begin
      perform public.start_batch(org,gen_random_uuid(),line_id,bad.n);
      raise exception 'Invalid batch accepted: %',bad.n;
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  if (select count(*) from public.stock_events) <> before_stock or exists(select from public.production_batches)
    or exists(select from public.work_orders) or exists(select from public.work_events) then
    raise exception 'Rejected batch left partial movements or work';
  end if;

  batch := public.start_batch(org,req,line_id,16);
  if public.start_batch(org,req,line_id,16) is distinct from batch
    or (select count(*) from public.production_batches) <> 1
    or not exists(select from public.production_batches where id=batch and request_id=req and quantity=16
      and order_line_id=line_id and created_by=owner_a and created_at is not null)
    or (select count(*) from public.work_orders) <> 2 or (select count(*) from public.work_events) <> 1 then
    raise exception 'Batch replay or audit mismatch';
  end if;
  select id into strict step_one from public.work_orders where batch_id=batch and position=1 and name='Cut' and target=16;
  select id into strict step_two from public.work_orders where batch_id=batch and position=2 and name='Pack' and target=16;
  if not exists(select from public.work_events where work_order_id=step_one and kind='start'
    and quantity=16 and created_by=owner_a and created_at is not null) then raise exception 'Missing auto start'; end if;

  -- 16 desks consume four ready tops plus 12 * 2 boards, not 16 * 2.
  for fixture in select * from (values('top',4),('board',24),('bolt',16)) as f(sku,n) loop
    if not exists(select from public.stock_events where variant_id=(ids->>fixture.sku)::uuid
        and warehouse_id=wh and kind='release' and order_line_id=line_id and reference='order-line:' || line_id
        and reserved_delta=-fixture.n and physical_delta=0)
      or not exists(select from public.stock_events where variant_id=(ids->>fixture.sku)::uuid
        and warehouse_id=wh and kind='issue' and physical_delta=-fixture.n and reserved_delta=0
        and reference='batch:' || batch) then
      raise exception 'Release or batch issue mismatch: %',fixture.sku;
    end if;
  end loop;
  if (select count(*) from public.stock_events) <> before_stock+6 then raise exception 'Double issue'; end if;
  begin
    perform public.start_batch(org,req,line_id,1);
    raise exception 'Changed batch replay accepted';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  begin
    perform public.post_stock_event(org,gen_random_uuid(),wh,(ids->>'board')::uuid,'release',1,'order-line:' || line_id);
    raise exception 'Manual order release accepted';
  exception when insufficient_privilege or invalid_parameter_value then null;
  end;

  begin
    perform public.post_stock_event(org,gen_random_uuid(),wh,bolt,'issue',1,'batch:' || batch);
    raise exception 'Manual batch issue accepted';
  exception when insufficient_privilege then null;
  end;

  good_id := public.report_work(org,work_key,step_one,'good',8);
  if public.report_work(org,work_key,step_one,'good',8) is distinct from good_id
    or not exists(select from public.work_events where id=good_id and work_order_id=step_one
      and request_id=work_key and kind='good' and quantity=8 and created_by=owner_a) then
    raise exception 'Good report replay mismatch';
  end if;
  for bad in select * from (values
    (work_key,step_one,'good',1),(gen_random_uuid(),step_one,'good',9),
    (gen_random_uuid(),step_one,'start',1),(gen_random_uuid(),step_two,'good',1),
    (gen_random_uuid(),step_two,'start',9),(gen_random_uuid(),step_two,'start',0),
    (gen_random_uuid(),step_one,'good',-1),(gen_random_uuid(),step_two,'unknown',1)
  ) as f(token,step,action,n) loop
    begin
      perform public.report_work(org,bad.token,bad.step,bad.action,bad.n);
      raise exception 'Invalid work accepted: % %',bad.action,bad.n;
    exception when invalid_parameter_value or check_violation or unique_violation then null;
    end;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_b)::text,true);
  perform public.report_work(org,gen_random_uuid(),step_two,'start',8);
  begin
    perform public.report_work(org,gen_random_uuid(),step_two,'start',1);
    raise exception 'Cumulative start exceeded previous good';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.report_work(org,gen_random_uuid(),step_two,'good',8);
  begin
    perform public.report_work(org,gen_random_uuid(),step_two,'good',1);
    raise exception 'Cumulative good exceeded start';
  exception when invalid_parameter_value or check_violation then null;
  end;
  if (select count(*) from public.work_events) <> 4
    or not exists(select from public.work_events where work_order_id=step_two and kind='start'
      and quantity=8 and created_by=owner_b) then raise exception 'Step totals mismatch'; end if;

  po := public.create_purchase(org,gen_random_uuid(),supplier,wh,bolt,2,5,'TRY',current_date+3,line_id);
  perform public.receive_purchase(org,gen_random_uuid(),po,2);
  begin
    perform public.start_batch(org,gen_random_uuid(),line_id,3);
    raise exception 'Exceeded 20 ordered - 2 ready - 16 started';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.start_batch(org,gen_random_uuid(),line_id,2);
  if (select sum(quantity) from public.production_batches where order_line_id=line_id) <> 18
    or (select sum(physical_delta) from public.stock_events where variant_id=(ids->>'board')::uuid) <> 0
    or (select sum(physical_delta) from public.stock_events where variant_id=bolt) <> 5
    or (select sum(reserved_delta) from public.stock_events where variant_id=desk) <> 2
    or exists(select from public.stock_events where order_line_id=line_id and variant_id<>desk
      group by variant_id having sum(reserved_delta)<>0) then raise exception 'Final material balances'; end if;

  -- Supply a valid alternative order so a missing version cannot be masked by stock shortage.
  perform public.post_stock_event(org,gen_random_uuid(),wh,(ids->>'board')::uuid,'receipt',2,'Extra');
  perform public.save_production_version(org,(ids->>'no-bom')::uuid,'route',route);
  perform public.save_production_version(org,(ids->>'no-route')::uuid,'bom',child);
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',current_date+10,
    jsonb_build_array(jsonb_build_object('variantId',ids->'no-bom','quantity',1,'unitPrice',100),
      jsonb_build_object('variantId',ids->'no-route','quantity',1,'unitPrice',100)));
  perform public.save_production_version(org,(ids->>'no-bom')::uuid,'bom',child);
  perform public.save_production_version(org,(ids->>'no-route')::uuid,'route',route);
  if (select count(*) from public.order_lines where order_id=sale) <> 2 then raise exception 'Missing fixtures'; end if;
  for fixture in select id from public.order_lines where order_id=sale loop
    begin
      perform public.start_batch(org,gen_random_uuid(),fixture.id,1);
      raise exception 'Used unpinned BOM or route';
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;

  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.production_batches) or exists(select from public.work_orders)
      or exists(select from public.work_events) then raise exception 'Unauthorized production read'; end if;
    begin
      perform public.start_batch(org,req,line_id,16);
      raise exception 'Unauthorized batch replay';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.report_work(org,work_key,step_one,'good',8);
      raise exception 'Unauthorized work replay';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.report_work(org,gen_random_uuid(),step_one,'good',1);
      raise exception 'Unauthorized work report';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$batch$;
rollback;
