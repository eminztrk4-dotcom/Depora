-- Sprint 12: finished inventory, package integrity and per-trip deliveries.
begin;
do $shipping$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  alice uuid := gen_random_uuid();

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

  chair uuid := gen_random_uuid();
  chair_line uuid;
  batch uuid;
  first_step uuid;
  final_step uuid;
  receipt_key uuid := gen_random_uuid();
  draft_key uuid := gen_random_uuid();
  delivery_key uuid := gen_random_uuid();
  receipt uuid;
  trip uuid;
  trip2 uuid;
  trip3 uuid;
  chair_trip uuid;
  delivery uuid;
  ready jsonb;
  draft jsonb;
  four jsonb;
  one_box jsonb := '[{"groupNo":1,"name":"Box","loaded":true}]';
  bad jsonb;
  actor uuid;
  rel text;
  action text;
  before_count bigint;
begin
  insert into auth.users(id) values(boss),(alice),(disabled),(outsider);
  insert into public.organizations(id,name) values(org,'Shipping'),(other_org,'Other');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,boss,array['owner'],true),(org,alice,array['worker'],true),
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


  insert into public.products(organization_id,code,name,kind,unit)
    values(org,'C','Chair','finished','adet') returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label) values(chair,org,product,'C','Chair');

  set local role anon;
  foreach rel in array array['public.accept_finished(uuid,uuid,uuid,integer)',
    'public.prepare_shipment(uuid,uuid,uuid,text,integer,jsonb)','public.dispatch_shipment(uuid,uuid,jsonb)',
    'public.record_delivery(uuid,uuid,uuid,text,integer,text)'] loop
    -- Structural guard only. A single PGlite session cannot prove contention behavior.
    if pg_get_functiondef(rel::regprocedure) !~* 'perform[[:space:]]+public[.]lock_purchase_scope[(]p_organization_id[)]' then
      raise exception 'Missing shipping scope lock: %',rel;
    end if;
    if has_function_privilege(current_user,rel,'execute') then raise exception 'Anonymous RPC: %',rel; end if;
  end loop;
  reset role;
  set local role authenticated;
  foreach rel in array array['public.shipments','public.delivery_events','public.finished_receipts'] loop
    if has_any_column_privilege('anon',rel,'SELECT,INSERT,UPDATE') or has_table_privilege('anon',rel,'DELETE')
      or has_any_column_privilege(current_user,rel,'INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE,TRUNCATE') then raise exception 'Unsafe grants: %',rel; end if;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',boss)::text,true);
  perform public.post_stock_event(org,gen_random_uuid(),wh,material,'receipt',4,'Seed');
  perform public.post_stock_event(org,gen_random_uuid(),wh,desk,'receipt',16,'Seed');
  perform public.post_stock_event(org,gen_random_uuid(),wh,chair,'receipt',40,'Seed');
  perform public.save_production_version(org,desk,'bom',jsonb_build_object('cuts','[]'::jsonb,
    'lines',jsonb_build_array(jsonb_build_object('componentId',material,'quantityPerUnit',1))));
  perform public.save_production_version(org,desk,'route','{"steps":["Cut","Pack"]}');
  sale := public.approve_sales_order(org,gen_random_uuid(),customer,wh,'Street',current_date+5,
    jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',20,'unitPrice',200),
      jsonb_build_object('variantId',chair,'quantity',40,'unitPrice',50)));
  select id into strict line_id from public.order_lines where order_id=sale and variant_id=desk;
  select id into strict chair_line from public.order_lines where order_id=sale and variant_id=chair;
  batch := public.start_batch(org,gen_random_uuid(),line_id,4);
  select id into strict first_step from public.work_orders where batch_id=batch and position=1;
  select id into strict final_step from public.work_orders where batch_id=batch and position=2;
  perform public.report_work(org,gen_random_uuid(),first_step,'good',4);
  perform public.report_work(org,gen_random_uuid(),final_step,'start',4);
  begin
    perform public.accept_finished(org,receipt_key,batch,1);
    raise exception 'Accepted before final good';
  exception when invalid_parameter_value or check_violation then null;
  end;

  -- SV-01: each of twelve desks has three packages. One missing in group 1.
  select jsonb_agg(jsonb_build_object('groupNo',g,'name',p.label,'loaded',true) order by g,p.n)
    into ready from generate_series(1,12) g cross join (values(1,'Top'),(2,'Legs'),(3,'Bolts')) p(n,label);
  draft := jsonb_set(ready,'{2,loaded}','false');
  select jsonb_agg(jsonb_build_object('groupNo',g,'name','Box','loaded',true) order by g)
    into four from generate_series(1,4) g;
  foreach bad in array array[four - 1, four || (four->0), jsonb_set(four,'{0,groupNo}','5')] loop
    begin
      perform public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck',4,bad);
      raise exception 'Invalid package group accepted';
    exception when invalid_parameter_value or check_violation or unique_violation then null;
    end;
  end loop;
  trip := public.prepare_shipment(org,draft_key,line_id,'Truck A',12,draft);
  trip2 := public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck B',4,four);
  if public.prepare_shipment(org,draft_key,line_id,'Truck A',12,draft) is distinct from trip then
    raise exception 'Draft replay mismatch';
  end if;
  begin
    perform public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck C',1,one_box);
    raise exception 'Draft exceeded ready stock';
  exception when invalid_parameter_value or check_violation then null;
  end;
  select count(*) into before_count from public.stock_events;
  foreach bad in array array[draft,ready - 1,jsonb_set(ready,'{0,name}','"Other"'),
    jsonb_set(jsonb_set(ready,'{0}',ready->1),'{1}',ready->0)] loop
    begin
      perform public.dispatch_shipment(org,trip,bad);
      raise exception 'Dispatched incomplete or changed package list';
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  begin
    perform public.record_delivery(org,gen_random_uuid(),trip,'delivered',1,null);
    raise exception 'Delivered draft';
  exception when invalid_parameter_value or check_violation then null;
  end;
  if not exists(select from public.shipments where id=trip and dispatched_at is null and packages=draft)
    or (select count(*) from public.stock_events) <> before_count then raise exception 'Draft changed'; end if;

  perform public.report_work(org,gen_random_uuid(),final_step,'good',4);
  receipt := public.accept_finished(org,receipt_key,batch,4);
  if public.accept_finished(org,receipt_key,batch,4) is distinct from receipt
    or (select count(*) from public.finished_receipts where batch_id=batch and id=receipt and quantity=4) <> 1
    or (select count(*) from public.stock_events) <> before_count+2
    or not exists(select from public.stock_events where variant_id=desk and kind='receipt' and physical_delta=4)
    or not exists(select from public.stock_events where order_line_id=line_id and variant_id=desk and reserved_delta=4)
    then raise exception 'Finished receipt not atomically reserved'; end if;
  begin
    perform public.accept_finished(org,gen_random_uuid(),batch,1);
    raise exception 'Cumulative receipt exceeded good';
  exception when invalid_parameter_value or check_violation then null;
  end;
  trip3 := public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck C',4,four);
  begin
    perform public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck D',1,one_box);
    raise exception 'Draft exceeded order';
  exception when invalid_parameter_value or check_violation then null;
  end;
  perform public.dispatch_shipment(org,trip,ready);
  perform public.dispatch_shipment(org,trip,ready);
  if (select count(*) from public.stock_events) <> before_count+4
    or not exists(select from public.shipments where id=trip and dispatched_at is not null and packages=ready)
    or not exists(select from public.stock_events where variant_id=desk and kind='release' and reserved_delta=-12
      and order_line_id=line_id)
    or not exists(select from public.stock_events where variant_id=desk and kind='issue' and physical_delta=-12)
    then raise exception 'Dispatch stock/replay mismatch'; end if;
  perform public.dispatch_shipment(org,trip2,four);
  select count(*) into before_count from public.stock_events;
  -- SV-02: no borrowing from the other truck.
  begin
    perform public.record_delivery(org,gen_random_uuid(),trip,'delivered',13,null);
    raise exception 'Delivered 13 of 12';
  exception when invalid_parameter_value or check_violation then null;
  end;
  delivery := public.record_delivery(org,delivery_key,trip,'delivered',12,null);
  if public.record_delivery(org,delivery_key,trip,'delivered',12,null) is distinct from delivery
    or (select count(*) from public.delivery_events) <> 1
    or not exists(select from public.delivery_events where shipment_id=trip and id=delivery and quantity=12)
    or (select count(*) from public.stock_events) <> before_count then raise exception 'Delivery replay mismatch'; end if;
  begin
    perform public.record_delivery(org,delivery_key,trip2,'delivered',1,null);
    raise exception 'Changed request replay';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  perform public.record_delivery(org,gen_random_uuid(),trip2,'delivered',4,null);
  perform public.dispatch_shipment(org,trip3,four);
  perform public.record_delivery(org,gen_random_uuid(),trip3,'delivered',4,null);
  select jsonb_agg(jsonb_build_object('groupNo',g,'name','Chair','loaded',true) order by g)
    into ready from generate_series(1,40) g;
  chair_trip := public.prepare_shipment(org,gen_random_uuid(),chair_line,'Truck D',40,ready);
  perform public.dispatch_shipment(org,chair_trip,ready);
  select count(*) into before_count from public.stock_events;
  perform public.record_delivery(org,gen_random_uuid(),chair_trip,'delivered',39,null);
  -- SV-03: inspect each order line separately.
  if (select count(*) from public.order_lines l where l.order_id=sale and l.quantity >
      (select coalesce(sum(d.quantity),0) from public.shipments s join public.delivery_events d on d.shipment_id=s.id
        where s.order_line_id=l.id and d.kind='delivered')) <> 1
    or (select sum(quantity) from public.delivery_events where shipment_id=chair_trip) <> 39 then
    raise exception 'Expected only chair line open';
  end if;
  foreach action in array array['returned','missing','damaged','rejected'] loop
    begin
      perform public.record_delivery(org,gen_random_uuid(),chair_trip,action,1,' ');
      raise exception 'Missing reason accepted for %',action;
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  perform public.record_delivery(org,gen_random_uuid(),chair_trip,'missing',1,'Not found');
  perform public.record_delivery(org,gen_random_uuid(),trip2,'returned',3,'Wrong color');
  begin
    perform public.record_delivery(org,gen_random_uuid(),trip2,'returned',2,'Excess');
    raise exception 'Return exceeded net delivered';
  exception when invalid_parameter_value or check_violation then null;
  end;
  foreach actor in array array[chair_trip,trip2] loop
    begin
      perform public.record_delivery(org,gen_random_uuid(),actor,'delivered',1,null);
      raise exception 'Missing or returned unit delivered again';
    exception when invalid_parameter_value or check_violation then null;
    end;
  end loop;
  if (select count(*) from public.stock_events) <> before_count
    or exists(select from public.stock_events where variant_id in (desk,chair)
      group by variant_id having sum(physical_delta)<>0 or sum(reserved_delta)<>0) then
    raise exception 'Delivery or return changed stock';
  end if;

  -- A separate trip consumes all remaining delivery capacity with two exceptions.
  perform public.post_stock_event(org,gen_random_uuid(),wh,chair,'receipt',4,'Extra');
  sale := public.approve_sales_order(org,gen_random_uuid(),customer,wh,'Street',current_date+5,
    jsonb_build_array(jsonb_build_object('variantId',chair,'quantity',4,'unitPrice',50)));
  select id into strict chair_line from public.order_lines where order_id=sale;
  chair_trip := public.prepare_shipment(org,gen_random_uuid(),chair_line,'Truck E',4,four);
  perform public.dispatch_shipment(org,chair_trip,four);
  select count(*) into before_count from public.stock_events;
  perform public.record_delivery(org,gen_random_uuid(),chair_trip,'damaged',2,'Cracked');
  perform public.record_delivery(org,gen_random_uuid(),chair_trip,'rejected',2,'Refused');
  begin
    perform public.record_delivery(org,gen_random_uuid(),chair_trip,'delivered',1,null);
    raise exception 'Damaged or rejected goods redelivered';
  exception when invalid_parameter_value or check_violation then null;
  end;
  if (select count(*) from public.stock_events) <> before_count then raise exception 'Unexpected stock return'; end if;

  foreach actor in array array[alice,disabled,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.shipments) or exists(select from public.finished_receipts)
      or exists(select from public.delivery_events) then raise exception 'Unauthorized shipping read'; end if;
    begin
      perform public.prepare_shipment(org,draft_key,line_id,'Truck A',12,draft);
      raise exception 'Unauthorized preparation';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.dispatch_shipment(org,trip2,four);
      raise exception 'Unauthorized dispatch';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.record_delivery(org,delivery_key,trip,'delivered',12,null);
      raise exception 'Unauthorized delivery';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.accept_finished(org,receipt_key,batch,4);
      raise exception 'Unauthorized acceptance';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$shipping$;
rollback;
