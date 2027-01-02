-- Sprint 15: cancellation and atomic replacement of untouched orders.
begin;
do $changes$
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
  revised uuid;
  cancel_key uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  new_bom uuid;
  actor uuid;
  new_route uuid;
  before_count bigint;
  original jsonb;
  replacement jsonb;
  invalid jsonb;
  recipe jsonb;
  action text;
  packages jsonb := '[{"groupNo":1,"name":"Desk","loaded":true}]';
  held_ids uuid[];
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
    values(panel,org,product,'P1','Oak');
  insert into public.products(organization_id,code,name,kind,unit)
    values(org,'D','Desk','finished','adet') returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label) values(desk,org,product,'D','Desk'),(spare,org,product,'D2','Second desk');


  if has_function_privilege('anon','public.change_sales_order(uuid,uuid,uuid,text,jsonb)','execute') then
    raise exception 'Anonymous order change';
  end if;
  -- Single-session guard for the same company lock used by dependent operations.
  if pg_get_functiondef('public.change_sales_order(uuid,uuid,uuid,text,jsonb)'::regprocedure)
    !~* 'perform[[:space:]]+public[.]lock_purchase_scope[(]p_organization_id[)]' then
    raise exception 'Missing company lock';
  end if;
  set local role authenticated;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.post_stock_event(org,gen_random_uuid(),wh,desk,'receipt',2,'Ready');
  perform public.post_stock_event(org,gen_random_uuid(),wh,panel,'receipt',3,'Material');
  recipe := jsonb_build_object('cuts','[]'::jsonb,'lines',jsonb_build_array(
    jsonb_build_object('componentId',panel,'quantityPerUnit',1)));
  perform public.save_production_version(org,desk,'bom',recipe);
  perform public.save_production_version(org,desk,'route','{"steps":["Cut"]}');
  original := jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',8,'unitPrice',200));
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Old',current_date+10,original);
  select id into strict line_id from public.order_lines where order_id=sale and allocated=2;
  perform public.post_stock_event(org,gen_random_uuid(),wh,panel,'receipt',1,'Later');
  perform public.allocate_material(org,gen_random_uuid(),line_id,panel,1);
  select array_agg(id order by id) into held_ids from public.stock_events where order_line_id=line_id;
  select count(*) into before_count from public.stock_events;

  foreach actor in array array[worker,inactive,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    begin
      perform public.change_sales_order(org,token,sale,'Unauthorized');
      raise exception 'Unauthorized cancellation';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.change_sales_order(other_org,token,sale,'Foreign');
    raise exception 'Foreign order changed';
  exception when invalid_parameter_value or insufficient_privilege or no_data_found then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  begin
    perform public.change_sales_order(org,token,sale,'  ');
    raise exception 'Blank reason accepted';
  exception when check_violation or invalid_parameter_value then null;
  end;

  -- Exercise each dependency alone. Roll back its fixture before testing the next.
  foreach action in array array['purchase','batch','shipment','cost'] loop
    begin
      case action
        when 'purchase' then
          perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,10,'TRY',current_date+2,line_id);
        when 'batch' then perform public.start_batch(org,gen_random_uuid(),line_id,1);
        when 'shipment' then perform public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck',1,packages);
        when 'cost' then
          insert into public.cost_reports(id,organization_id,line_id,snapshot)
            values(gen_random_uuid(),org,line_id,'{"total":200}');
      end case;
      begin
        perform public.change_sales_order(org,gen_random_uuid(),sale,'Cancel');
        raise exception 'Cancellation ignored %',action;
      exception when invalid_parameter_value or check_violation then null;
      end;
      raise sqlstate 'Z0001' using message='Discard dependency';
    exception when sqlstate 'Z0001' then null;
    end;
  end loop;

  new_bom := public.save_production_version(org,desk,'bom',jsonb_set(recipe,'{lines,0,quantityPerUnit}','2'));
  new_route := public.save_production_version(org,desk,'route','{"steps":["Assembly"]}');
  replacement := jsonb_build_object('address','New','dueDate',current_date+15,
    'lines',jsonb_build_array(jsonb_build_object('variantId',desk,'quantity',4,'unitPrice',250)));
  invalid := jsonb_set(replacement,'{lines}',original || jsonb_set(original,'{0,variantId}',to_jsonb(panel)));
  begin
    perform public.change_sales_order(org,token,sale,'Revise',invalid);
    raise exception 'Invalid second line accepted';
  exception when invalid_parameter_value or check_violation then null;
  end;
  if (select count(*) from public.orders) <> 1 or (select count(*) from public.stock_events) <> before_count
    or not exists(select from public.orders where id=sale and closed_reason is null
      and change_request_id is null and replacement_id is null) then raise exception 'Partial revision'; end if;

  revised := public.change_sales_order(org,token,sale,'Revise',replacement);
  if revised is null or revised=sale
    or public.change_sales_order(org,token,sale,'Revise',replacement) is distinct from revised
    or (select count(*) from public.orders) <> 2
    or not exists(select from public.orders where id=sale and closed_reason='Revise' and replacement_id=revised
      and change_request_id=token and address='Old')
    or not exists(select from public.orders where id=revised and address='New' and due_date=current_date+15
      and warehouse_id=wh and customer_id=buyer and closed_reason is null)
    or not exists(select from public.order_lines where order_id=revised and variant_id=desk and quantity=4
      and unit_price=250 and allocated=2 and bom_id=new_bom and route_id=new_route) then
    raise exception 'Revision identity, fields or pinned versions mismatch';
  end if;
  if (select array_agg(id order by id) from public.stock_events where order_line_id=line_id and kind='reserve')
       is distinct from held_ids
    or exists(select from public.stock_events where order_line_id=line_id group by variant_id having sum(reserved_delta)<>0)
    or (select sum(reserved_delta) from public.stock_events where variant_id=panel) is distinct from 4
    or (select sum(reserved_delta) from public.stock_events where variant_id=desk) is distinct from 2 then
    raise exception 'History lost or reservations not moved exactly once';
  end if;
  foreach invalid in array array[null::jsonb,jsonb_set(replacement,'{address}','"Other"'),
    jsonb_set(replacement,'{lines,0,unitPrice}','251')] loop
    begin
      perform public.change_sales_order(org,token,sale,'Revise',invalid);
      raise exception 'Changed replacement replay accepted';
    exception when invalid_parameter_value or unique_violation then null;
    end;
  end loop;
  begin
    perform public.change_sales_order(org,token,sale,'Different',replacement);
    raise exception 'Changed reason replay accepted';
  exception when invalid_parameter_value or unique_violation then null;
  end;
  if public.change_sales_order(org,cancel_key,revised,'Cancel') is distinct from revised then
    raise exception 'Cancellation returned wrong order';
  end if;
  if public.change_sales_order(org,cancel_key,revised,'Cancel') is distinct from revised then raise exception 'Cancellation replay'; end if;
  if not exists(select from public.orders where id=revised and closed_reason='Cancel'
      and replacement_id is null and change_request_id=cancel_key)
    or exists(select from public.stock_events group by order_line_id,variant_id having sum(reserved_delta)<>0)
    or exists(select from public.stock_events where kind not in ('receipt','reserve','release')) then
    raise exception 'Cancellation stock or history mismatch';
  end if;
  foreach action in array array['purchase','allocation','batch','shipment','cost','second change'] loop
    begin
      case action
        when 'purchase' then
          perform public.create_purchase(org,gen_random_uuid(),supplier,wh,panel,1,10,'TRY',current_date+2,line_id);
        when 'allocation' then perform public.allocate_material(org,gen_random_uuid(),line_id,panel,1);
        when 'batch' then perform public.start_batch(org,gen_random_uuid(),line_id,1);
        when 'shipment' then perform public.prepare_shipment(org,gen_random_uuid(),line_id,'Truck',1,packages);
        when 'cost' then
          insert into public.cost_reports(id,organization_id,line_id,snapshot)
            values(gen_random_uuid(),org,line_id,'{"total":200}');
        when 'second change' then perform public.change_sales_order(org,gen_random_uuid(),sale,'Again');
      end case;
      raise exception 'Closed line accepted %',action;
    exception when invalid_parameter_value or check_violation or insufficient_privilege then null;
    end;
  end loop;
  -- Two lines sharing the same component must each release their own reservation.
  perform public.save_production_version(org,spare,'bom',recipe);
  sale := public.approve_sales_order(org,gen_random_uuid(),buyer,wh,'Multi',current_date+10,
    jsonb_set(original,'{0,quantity}','3') || jsonb_set(jsonb_set(original,'{0,quantity}','2'),'{0,variantId}',to_jsonb(spare)));
  if (select count(*) from public.order_lines where order_id=sale) <> 2 then raise exception 'Expected two lines'; end if;
  perform public.change_sales_order(org,gen_random_uuid(),sale,'Cancel both');
  if exists(select from public.stock_events e join public.order_lines l on e.order_line_id=l.id
    where l.order_id=sale group by e.order_line_id,e.variant_id having sum(e.reserved_delta)<>0) then
    raise exception 'Outstanding multi-line reservation';
  end if;
end;
$changes$;
rollback;
