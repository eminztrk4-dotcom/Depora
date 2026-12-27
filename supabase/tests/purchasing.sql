-- Sprint 09: isolated purchase and receipt lifecycle.
begin;
do $test$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  supplier uuid := gen_random_uuid();
  disabled uuid := gen_random_uuid();
  foreign_supplier uuid := gen_random_uuid();
  wh uuid := gen_random_uuid();
  wh2 uuid := gen_random_uuid();
  foreign_wh uuid := gen_random_uuid();
  branch_a uuid := gen_random_uuid();
  branch_b uuid := gen_random_uuid();
  fixture record;
  product uuid;
  ids jsonb;
  panel uuid;
  semi uuid;
  desk uuid;
  actor uuid;
  rel text;
  req uuid := gen_random_uuid();
  accept_key uuid := gen_random_uuid();
  sale uuid;
  sales_line uuid;
  po uuid;
  received uuid;
  free_po uuid;
  expected date := current_date + 5;
  bad record;
  event_count bigint;
begin
  insert into auth.users(id) values(owner_a),(owner_b),(worker_id),(inactive_id),(outsider);
  insert into public.organizations(id,name) values(org,'Purchase A'),(other_org,'Purchase B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_a,array['owner'],true),(org,owner_b,array['owner'],true),
    (org,worker_id,array['worker'],true),(org,inactive_id,array['owner'],false),
    (other_org,outsider,array['owner'],true);
  insert into public.branches(id,organization_id,name) values(branch_a,org,'A'),(branch_b,other_org,'B');
  insert into public.warehouses(id,organization_id,branch_id,name) values
    (wh,org,branch_a,'A'),(wh2,org,branch_a,'A2'),(foreign_wh,other_org,branch_b,'B');
  insert into public.parties(id,organization_id,kind,code,name,active) values
    (buyer,org,'customer','C','Buyer',true),(supplier,org,'supplier','S','Supplier',true),
    (disabled,org,'supplier','D','Disabled',false),(foreign_supplier,other_org,'supplier','F','Other',true);
  for fixture in select * from (values
    (org,'desk','finished','adet'),(org,'top','semi','kg'),(org,'panel','raw','panel'),
    (org,'off','raw','adet'),(other_org,'foreign','raw','adet')
  ) as f(tenant,sku,kind,unit) loop
    insert into public.products(organization_id,code,name,kind,unit,active)
      values(fixture.tenant,fixture.sku,fixture.sku,fixture.kind,fixture.unit,fixture.sku <> 'off')
      returning id into product;
    insert into public.variants(organization_id,product_id,sku,label)
      values(fixture.tenant,product,fixture.sku,fixture.sku);
  end loop;
  select jsonb_object_agg(sku,id) into ids from public.variants where organization_id in (org,other_org);
  panel := (ids->>'panel')::uuid;
  semi := (ids->>'top')::uuid;
  desk := (ids->>'desk')::uuid;

  -- Structural regression guard only. PGlite runs one session.
  if pg_get_functiondef('public.lock_purchase_scope(uuid)'::regprocedure)
     !~* 'from[[:space:]]+public[.]organizations[^;]*for[[:space:]]+(no[[:space:]]+key[[:space:]]+)?update' then
    raise exception 'Missing shared purchase scope lock';
  end if;
  foreach rel in array array[
    'public.create_purchase(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,date,uuid)',
    'public.receive_purchase(uuid,uuid,uuid,numeric)'
  ] loop
    if pg_get_functiondef(rel::regprocedure) !~* 'perform[[:space:]]+public[.]lock_purchase_scope[(]p_organization_id[)]' then
      raise exception 'Purchase scope lock missing in %',rel;
    end if;
  end loop;

  set local role anon;
  if has_function_privilege(current_user,'public.create_purchase(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,date,uuid)','execute')
    or has_function_privilege(current_user,'public.receive_purchase(uuid,uuid,uuid,numeric)','execute') then
    raise exception 'Anonymous purchase RPC';
  end if;
  foreach rel in array array['public.purchase_orders','public.purchase_receipts'] loop
    if has_any_column_privilege(current_user,rel,'SELECT,INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE') then raise exception 'Anonymous access to %',rel; end if;
  end loop;
  reset role;
  set local role authenticated;
  foreach rel in array array['public.purchase_orders','public.purchase_receipts'] loop
    if has_any_column_privilege(current_user,rel,'INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE,TRUNCATE') then raise exception 'Direct writes to %',rel; end if;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_a)::text,true);
  -- Twelve panels needed, two already reserved. Only ten can be ordered.
  perform public.post_stock_event(org,gen_random_uuid(),wh,panel,'receipt',2,'Seed');
  perform public.save_production_version(org,desk,'bom',jsonb_build_object('cuts','[]'::jsonb,
    'lines',jsonb_build_array(jsonb_build_object('componentId',panel,'quantityPerUnit',1))));
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',expected+5,
    jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',12,'unitPrice',300)));
  select id into strict sales_line from public.order_lines where order_id=sale;
  select count(*) into event_count from public.stock_events;

  for bad in select * from (values
    ('customer',buyer,wh,panel,1,20,'TRY',null::uuid),
    ('inactive supplier',disabled,wh,panel,1,20,'TRY',null),
    ('foreign supplier',foreign_supplier,wh,panel,1,20,'TRY',null),
    ('foreign warehouse',supplier,foreign_wh,panel,1,20,'TRY',null),
    ('foreign variant',supplier,wh,(ids->>'foreign')::uuid,1,20,'TRY',null),
    ('inactive product',supplier,wh,(ids->>'off')::uuid,1,20,'TRY',null),
    ('finished',supplier,wh,desk,1,20,'TRY',null),
    ('fractional panel',supplier,wh,panel,1.5,20,'TRY',null),
    ('scale',supplier,wh,semi,1.0001,20,'TRY',null),
    ('price scale',supplier,wh,panel,1,20.001,'TRY',null),
    ('negative price',supplier,wh,panel,1,-1,'TRY',null),
    ('zero',supplier,wh,panel,0,20,'TRY',null),
    ('currency',supplier,wh,panel,1,20,'GBP',null),
    ('wrong warehouse',supplier,wh2,panel,1,20,'TRY',sales_line),
    ('unrelated material',supplier,wh,semi,1,20,'TRY',sales_line),
    ('over demand',supplier,wh,panel,11,20,'TRY',sales_line)
  ) as f(label,vendor,store,v,q,price,cur,line) loop
    begin
      perform public.create_purchase(org,gen_random_uuid(),bad.vendor,bad.store,bad.v,bad.q,bad.price,bad.cur,expected,bad.line);
      raise exception 'Invalid purchase accepted: %',bad.label;
    exception when insufficient_privilege or invalid_parameter_value or check_violation
      or foreign_key_violation or no_data_found then null;
    end;
  end loop;

  po := public.create_purchase(org,req,supplier,wh,panel,10,12.25,'TRY',expected,sales_line);
  if public.create_purchase(org,req,supplier,wh,panel,10,12.25,'TRY',expected,sales_line) is distinct from po
    or (select count(*) from public.purchase_orders) <> 1
    or not exists(select from public.purchase_orders where id=po and request_id=req and supplier_id=supplier
      and warehouse_id=wh and variant_id=panel and quantity=10 and unit_price=12.25 and currency='TRY'
      and expected_date=expected and order_line_id=sales_line and created_at is not null)
    or (select count(*) from public.stock_events) <> event_count then
    raise exception 'Purchase replay, fields or in-transit balance mismatch';
  end if;
  begin
    perform public.create_purchase(org,req,supplier,wh,panel,10,12.25,'USD',expected,null);
    raise exception 'Changed purchase replay accepted';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  received := public.receive_purchase(org,accept_key,po,6);
  if public.receive_purchase(org,accept_key,po,6) is distinct from received
    or (select count(*) from public.purchase_receipts) <> 1
    or not exists(select from public.purchase_receipts r join public.stock_events e on e.id=r.stock_event_id
      where r.id=received and r.purchase_id=po and r.request_id=accept_key and r.quantity=6
        and e.kind='receipt' and e.physical_delta=6 and e.warehouse_id=wh and e.variant_id=panel)
    or not exists(select from public.stock_events where order_line_id=sales_line and kind='reserve'
      and reference='order-line:' || sales_line and variant_id=panel and warehouse_id=wh and reserved_delta=6)
    or (select count(*) from public.stock_events) <> event_count+2 then
    raise exception 'Partial receipt or linked reservation mismatch';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_b)::text,true);
  begin
    perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,12.25,'TRY',expected,sales_line);
    raise exception 'Pending four units purchased twice';
  exception when invalid_parameter_value or check_violation then null;
  end;
  for bad in select * from (values(accept_key,2),(gen_random_uuid(),5),(gen_random_uuid(),1.5),
    (gen_random_uuid(),0),(gen_random_uuid(),-1)) as f(token,q) loop
    begin
      perform public.receive_purchase(org,bad.token,po,bad.q);
      raise exception 'Invalid receipt accepted: %',bad.q;
    exception when invalid_parameter_value or check_violation or unique_violation then null;
    end;
  end loop;
  if (select sum(quantity) from public.purchase_receipts where purchase_id=po) <> 6
    or (select count(*) from public.stock_events) <> event_count+2 then
    raise exception 'Rejected operation affected stock';
  end if;
  perform public.receive_purchase(org,gen_random_uuid(),po,4);
  if (select sum(quantity) from public.purchase_receipts where purchase_id=po) <> 10
    or (select sum(physical_delta) from public.stock_events where variant_id=panel) <> 12
    or (select sum(reserved_delta) from public.stock_events where order_line_id=sales_line and variant_id=panel) <> 12 then
    raise exception 'Final receipt did not close the exact shortage';
  end if;
  begin
    perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,12.25,'TRY',expected,sales_line);
    raise exception 'Closed shortage purchased twice';
  exception when invalid_parameter_value or check_violation then null;
  end;

  begin
    perform public.receive_purchase(org,gen_random_uuid(),po,1);
    raise exception 'Closed purchase accepted extra receipt';
  exception when invalid_parameter_value or check_violation then null;
  end;
  if public.receive_purchase(org,accept_key,po,6) is distinct from received
    or (select count(*) from public.purchase_receipts where purchase_id=po) <> 2 then
    raise exception 'Replay after completion duplicated receipt';
  end if;

  -- Unassigned purchases add free stock without creating a sales reservation.
  free_po := public.create_purchase(org,gen_random_uuid(),supplier,wh,semi,2.125,4.75,'USD',expected);
  begin
    perform public.receive_purchase(org,gen_random_uuid(),free_po,0.0001);
    raise exception 'Receipt precision exceeded';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.receive_purchase(org,gen_random_uuid(),free_po,1.125);
  if (select count(*) from public.stock_events where variant_id=semi) <> 1
    or not exists(select from public.stock_events where variant_id=semi and physical_delta=1.125
      and reserved_delta=0 and order_line_id is null) then raise exception 'Free stock mismatch'; end if;
  perform public.create_purchase(org,gen_random_uuid(),supplier,wh2,panel,1,5,'EUR',expected);

  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.purchase_orders) or exists(select from public.purchase_receipts) then
      raise exception 'Unauthorized read by %',actor;
    end if;
    begin
      perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,5,'TRY',expected);
      raise exception 'Unauthorized creation';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.receive_purchase(org,gen_random_uuid(),free_po,1);
      raise exception 'Unauthorized receipt';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.receive_purchase(org,accept_key,po,6);
      raise exception 'Unauthorized receipt replay';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.receive_purchase(other_org,gen_random_uuid(),free_po,1);
    raise exception 'Cross-tenant receipt';
  exception when insufficient_privilege or invalid_parameter_value or no_data_found then null;
  end;
end;
$test$;
rollback;
