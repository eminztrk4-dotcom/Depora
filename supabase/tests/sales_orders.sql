-- Sprint 08: independent fixtures, two authenticated identities in sequence.
begin;
do $sales$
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
  disabled uuid := gen_random_uuid();
  foreign_buyer uuid := gen_random_uuid();
  wh uuid := gen_random_uuid();
  foreign_wh uuid := gen_random_uuid();
  branch_a uuid := gen_random_uuid();
  branch_b uuid := gen_random_uuid();
  ids jsonb;
  fixture record;
  product uuid;
  plain uuid;
  desk uuid;
  top_id uuid;
  actor uuid;
  rel text;
  req uuid := gen_random_uuid();
  first_order uuid;
  second_order uuid;
  made_order uuid;
  made_line uuid;
  due_on date := current_date + 14;
  lines jsonb;
  made_lines jsonb;
  child_payload jsonb;
  parent_payload jsonb;
  frozen_bom uuid;
  frozen_route uuid;
  ref text;
  action text;
  bad record;
  prior_count bigint;
begin
  insert into auth.users(id) values(owner_a),(owner_b),(worker_id),(inactive_id),(outsider);
  insert into public.organizations(id,name) values(org,'Sales A'),(other_org,'Sales B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_a,array['owner'],true),(org,owner_b,array['owner'],true),
    (org,worker_id,array['worker'],true),(org,inactive_id,array['owner'],false),
    (other_org,outsider,array['owner'],true);
  insert into public.branches(id,organization_id,name) values(branch_a,org,'A'),(branch_b,other_org,'B');
  insert into public.warehouses(id,organization_id,branch_id,name)
    values(wh,org,branch_a,'A'),(foreign_wh,other_org,branch_b,'B');
  insert into public.parties(id,organization_id,kind,code,name,active) values
    (buyer,org,'customer','C','Buyer',true),(supplier,org,'supplier','S','Supplier',true),
    (disabled,org,'customer','D','Disabled',false),(foreign_buyer,other_org,'customer','C','Other',true);
  for fixture in select * from (values
    (org,'plain','finished'),(org,'desk','finished'),(org,'top','semi'),
    (org,'board','raw'),(org,'bolt','raw'),(org,'retired','finished'),
    (other_org,'foreign','finished')
  ) as f(tenant,sku,kind) loop
    insert into public.products(organization_id,code,name,kind,unit,active)
      values(fixture.tenant,fixture.sku,fixture.sku,fixture.kind,'adet',fixture.sku <> 'retired')
      returning id into product;
    insert into public.variants(organization_id,product_id,sku,label)
      values(fixture.tenant,product,fixture.sku,fixture.sku);
  end loop;
  select jsonb_object_agg(sku,id) into ids from public.variants where organization_id in (org,other_org);
  plain := (ids->>'plain')::uuid;
  desk := (ids->>'desk')::uuid;
  top_id := (ids->>'top')::uuid;
  lines := jsonb_build_array(jsonb_build_object('variantId',plain,'quantity',8,'unitPrice',125.50));

  set local role anon;
  if has_function_privilege(current_user,
    'public.approve_sales_order(uuid,uuid,uuid,uuid,text,date,jsonb)','execute') then
    raise exception 'Anonymous approval';
  end if;
  foreach rel in array array['public.orders','public.order_lines'] loop
    if has_any_column_privilege(current_user,rel,'SELECT,INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE') then raise exception 'Anonymous access to %',rel; end if;
  end loop;
  reset role;
  set local role authenticated;
  foreach rel in array array['public.orders','public.order_lines'] loop
    if has_any_column_privilege(current_user,rel,'INSERT,UPDATE')
      or has_table_privilege(current_user,rel,'DELETE,TRUNCATE') then raise exception 'Direct writes to %',rel; end if;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_a)::text,true);
  perform public.post_stock_event(org,gen_random_uuid(),wh,plain,'receipt',10,'Stock');

  -- ST-01: no BOM required. Replay after depletion must not allocate again.
  first_order := public.approve_sales_order(org,req,buyer,wh,'Street',due_on,lines);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_b)::text,true);
  second_order := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',due_on,lines);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_a)::text,true);
  if public.approve_sales_order(org,req,buyer,wh,'Street',due_on,lines) is distinct from first_order
    or (select count(*) from public.orders) <> 2 or (select count(*) from public.order_lines) <> 2
    or not exists(select from public.orders where id=first_order and request_id=req and customer_id=buyer
      and warehouse_id=wh and address='Street' and due_date=due_on and created_at is not null)
    or not exists(select from public.order_lines where order_id=first_order and allocated=8 and unit_price=125.50)
    or not exists(select from public.order_lines where order_id=second_order and allocated=2
      and quantity-allocated=6 and bom_id is null and route_id is null)
    or (select count(*) from public.stock_events where kind='reserve') <> 2 then
    raise exception 'ST-01 allocation or request replay mismatch';
  end if;
  for fixture in select * from (values(first_order,owner_a,8),(second_order,owner_b,2)) as f(ord,who,n) loop
    select e.reference into strict ref from public.stock_events e
      join public.order_lines l on l.id=e.order_line_id
      where l.order_id=fixture.ord and e.kind='reserve' and e.variant_id=plain and e.warehouse_id=wh
        and e.reserved_delta=fixture.n and e.created_by=fixture.who;
  end loop;
  foreach action in array array['release','reserve'] loop
    begin
      perform public.post_stock_event(org,gen_random_uuid(),wh,plain,action,1,ref);
      raise exception 'Manual % accepted for order reference',action;
    exception when invalid_parameter_value or insufficient_privilege or check_violation then null;
    end;
  end loop;

  -- ST-04: 20 desks - 8 ready = 12 tops. Two ready tops leave 10 * 2 boards.
  -- The newer child consumes only one board, so following it would incorrectly reserve 10.
  for fixture in select * from (values('desk',8),('top',2),('board',24),('bolt',7)) as f(sku,n) loop
    perform public.post_stock_event(org,gen_random_uuid(),wh,(ids->>fixture.sku)::uuid,'receipt',fixture.n,'Stock');
  end loop;
  child_payload := jsonb_build_object('cuts','[]'::jsonb,'lines',jsonb_build_array(
    jsonb_build_object('componentId',ids->'board','quantityPerUnit',2)));
  parent_payload := jsonb_build_object('cuts','[]'::jsonb,'lines',jsonb_build_array(
    jsonb_build_object('componentId',top_id,'quantityPerUnit',1),
    jsonb_build_object('componentId',ids->'bolt','quantityPerUnit',1)));
  perform public.save_production_version(org,top_id,'bom',child_payload);
  perform public.save_production_version(org,desk,'bom',child_payload);
  frozen_bom := public.save_production_version(org,desk,'bom',parent_payload);
  perform public.save_production_version(org,top_id,'bom',jsonb_set(child_payload,'{lines,0,quantityPerUnit}','1'));
  perform public.save_production_version(org,desk,'route','{"steps":["Old"]}');
  frozen_route := public.save_production_version(org,desk,'route','{"steps":["Assembly"]}');
  made_lines := jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',20,'unitPrice',2500));
  made_order := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',due_on,made_lines);
  perform public.save_production_version(org,desk,'bom',child_payload);
  perform public.save_production_version(org,desk,'route','{"steps":["New"]}');
  select id into strict made_line from public.order_lines where order_id=made_order and variant_id=desk
    and allocated=8 and quantity-allocated=12 and bom_id=frozen_bom and route_id=frozen_route;
  for fixture in select * from (values('desk',8,20),('top',2,12),('board',20,20),('bolt',7,12)) as f(sku,n,demand) loop
    if not exists(select from public.stock_events where order_line_id=made_line and kind='reserve'
      and warehouse_id=wh and variant_id=(ids->>fixture.sku)::uuid and reserved_delta=fixture.n
      and quantity=fixture.demand) then raise exception 'ST-04 demand or allocation mismatch: %',fixture.sku; end if;
  end loop;
  if (select count(*) from public.stock_events where kind='reserve') <> 6
     or exists(select from public.stock_events where kind='reserve' and order_line_id is null) then
    raise exception 'Duplicate or unlinked reservation';
  end if;

  select count(*) into prior_count from public.stock_events;
  for bad in
    select * from (values
      ('changed address',req,buyer,wh,'Other',lines),
      ('fractional price',gen_random_uuid(),buyer,wh,'Street',jsonb_set(lines,'{0,unitPrice}','1.005')),
      ('changed price',req,buyer,wh,'Street',jsonb_set(lines,'{0,unitPrice}','126')),
      ('changed quantity',req,buyer,wh,'Street',jsonb_set(lines,'{0,quantity}','7')),
      ('supplier',gen_random_uuid(),supplier,wh,'Street',lines),
      ('inactive buyer',gen_random_uuid(),disabled,wh,'Street',lines),
      ('foreign buyer',gen_random_uuid(),foreign_buyer,wh,'Street',lines),
      ('foreign warehouse',gen_random_uuid(),buyer,foreign_wh,'Street',lines),
      ('empty order',gen_random_uuid(),buyer,wh,'Street','[]'::jsonb),
      ('invalid second line',gen_random_uuid(),buyer,wh,'Street',lines || jsonb_set(lines,'{0,variantId}',ids->'retired'))
    ) as f(label,token,party,store,addr,items)
    union all select 'variant ' || sku,gen_random_uuid(),buyer,wh,'Street',jsonb_set(lines,'{0,variantId}',ids->sku)
      from unnest(array['retired','foreign','top','board']) t(sku)
  loop
    begin
      perform public.approve_sales_order(org,bad.token,bad.party,bad.store,bad.addr,due_on,bad.items);
      raise exception 'Accepted invalid order: %',bad.label;
    exception when insufficient_privilege or invalid_parameter_value or check_violation
      or foreign_key_violation or no_data_found or unique_violation then null;
    end;
  end loop;
  if (select count(*) from public.stock_events) <> prior_count or (select count(*) from public.orders) <> 3
    or (select count(*) from public.order_lines) <> 3 then raise exception 'Partial order persisted'; end if;

  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.orders) or exists(select from public.order_lines)
      or exists(select from public.stock_events) then raise exception 'Unauthorized read by %',actor; end if;
    begin
      perform public.approve_sales_order(org,req,buyer,wh,'Street',due_on,lines);
      raise exception 'Unauthorized replay by %',actor;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Street',due_on,lines);
      raise exception 'Unauthorized approval by %',actor;
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$sales$;
rollback;
