begin;
do $cost$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  report_id uuid := gen_random_uuid();
  tenant uuid;
  actor uuid;
  invalid_snapshot jsonb;
  saved_at timestamptz;
begin
  insert into auth.users(id) values (owner_id),(worker_id),(inactive_id),(outsider);
  -- One line per tenant. Reuse its fixture UUID across the related tables.
  foreach tenant in array array[org,other_org] loop
    insert into public.organizations(id,name) values (tenant,'Cost test');
    insert into public.branches(id,organization_id,name) values (tenant,tenant,'Office');
    insert into public.warehouses(id,organization_id,branch_id,name) values (tenant,tenant,tenant,'Depot');
    insert into public.parties(id,organization_id,kind,code,name) values (tenant,tenant,'customer','C','Buyer');
    insert into public.products(id,organization_id,code,name,kind,unit)
      values (tenant,tenant,'P','Desk','finished','adet');
    insert into public.variants(id,organization_id,product_id,sku,label)
      values (tenant,tenant,tenant,'SKU','Desk');
    insert into public.orders(id,organization_id,request_id,customer_id,warehouse_id,address,due_date)
      values (tenant,tenant,gen_random_uuid(),tenant,tenant,'Street',current_date);
    insert into public.order_lines(id,organization_id,order_id,position,variant_id,quantity,unit_price,allocated)
      values (tenant,tenant,tenant,1,tenant,1,2500,0);
  end loop;
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_id,array['owner'],true),(org,worker_id,array['worker'],true),
    (org,inactive_id,array['owner'],false),(other_org,outsider,array['owner'],true);

  set local role anon;
  if has_any_column_privilege(current_user,'public.cost_reports','SELECT,INSERT,UPDATE')
     or has_table_privilege(current_user,'public.cost_reports','DELETE,TRUNCATE') then
    raise exception 'Anonymous access to costs';
  end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id)::text,true);
  if has_column_privilege(current_user,'public.cost_reports','created_at','INSERT')
     or has_any_column_privilege(current_user,'public.cost_reports','UPDATE')
     or has_table_privilege(current_user,'public.cost_reports','DELETE,TRUNCATE') then
    raise exception 'Client can overwrite cost history or supply a timestamp';
  end if;
  insert into public.cost_reports(id,organization_id,line_id,snapshot)
    values (report_id,org,org,'{"total":1852}') returning created_at into saved_at;
  insert into public.cost_reports(id,organization_id,line_id,snapshot)
    values (gen_random_uuid(),org,org,'{"total":1900}');
  if saved_at is null or (select count(*) from public.cost_reports where line_id = org) <> 2
     or not exists (select from public.cost_reports where id = report_id and snapshot = '{"total":1852}') then
    raise exception 'Missing cost history';
  end if;
  begin
    insert into public.cost_reports(id,organization_id,line_id,snapshot) values (report_id,org,org,'{}');
    raise exception 'Duplicate report id accepted';
  exception when unique_violation then null;
  end;
  foreach invalid_snapshot in array array['[]'::jsonb,'null'::jsonb,'42'::jsonb,null::jsonb] loop
    begin
      insert into public.cost_reports(id,organization_id,line_id,snapshot)
        values (gen_random_uuid(),org,org,invalid_snapshot);
      raise exception 'Invalid snapshot accepted';
    exception when check_violation or not_null_violation then null;
    end;
  end loop;
  begin
    insert into public.cost_reports(id,organization_id,line_id,snapshot)
      values (gen_random_uuid(),org,other_org,'{}');
    raise exception 'Foreign order line accepted';
  exception when foreign_key_violation then null;
  end;
  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor)::text,true);
    if exists (select from public.cost_reports where id = report_id) then
      raise exception 'Unauthorized cost visibility';
    end if;
    begin
      insert into public.cost_reports(id,organization_id,line_id,snapshot)
        values (gen_random_uuid(),org,org,'{}');
      raise exception 'Unauthorized cost insertion';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$cost$;
rollback;
