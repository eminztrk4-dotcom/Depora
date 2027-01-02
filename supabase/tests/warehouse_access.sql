-- Sprint 15: optional, read-only warehouse counting access.
begin;
do $access$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  worker uuid := gen_random_uuid();
  colleague uuid := gen_random_uuid();
  inactive uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  foreign_worker uuid := gen_random_uuid();
  branch_a uuid := gen_random_uuid();
  branch_b uuid := gen_random_uuid();
  src uuid := gen_random_uuid();
  dst uuid := gen_random_uuid();
  foreign_wh uuid := gen_random_uuid();
  product uuid;
  panel uuid := gen_random_uuid();
  actor uuid;
  endpoint text;
  target record;
  owner_claims text := jsonb_build_object('role','authenticated','sub',boss)::text;
  worker_claims text := jsonb_build_object('role','authenticated','sub',worker)::text;
begin
  insert into auth.users(id) values(boss),(worker),(colleague),(inactive),(outsider),(foreign_worker);
  insert into public.organizations(id,name) values(org,'Count A'),(other_org,'Count B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,boss,array['owner'],true),(other_org,outsider,array['owner'],true),
    (org,worker,array['worker'],true),(org,colleague,array['worker'],true),
    (org,inactive,array['worker'],false),(other_org,foreign_worker,array['worker'],true);
  insert into public.branches(id,organization_id,name) values(branch_a,org,'A'),(branch_b,other_org,'B');
  insert into public.warehouses(id,organization_id,branch_id,name) values
    (src,org,branch_a,'Source'),(dst,org,branch_a,'Target'),(foreign_wh,other_org,branch_b,'Other');
  insert into public.products(organization_id,code,name,kind,unit,purchase_price,sale_price)
    values(org,'P','Panel','raw','panel',25,40) returning id into product;
  insert into public.variants(id,organization_id,product_id,sku,label)
    values(panel,org,product,'P-01','Oak');

  insert into public.parties(id,organization_id,kind,code,name) values(org,org,'customer','C','Buyer');
  insert into public.orders(id,organization_id,request_id,customer_id,warehouse_id,address,due_date)
    values(org,org,gen_random_uuid(),org,dst,'Street',current_date);
  insert into public.order_lines(id,organization_id,order_id,position,variant_id,quantity,unit_price,allocated)
    values(org,org,org,1,panel,1,40,0);
  insert into public.cost_reports(id,organization_id,line_id,snapshot)
    values(gen_random_uuid(),org,org,'{"total":25}');

  -- Structural check only. The local runner has one database connection.
  endpoint := pg_get_functiondef('public.set_warehouse_access(uuid,uuid,uuid,boolean)'::regprocedure);
  if endpoint !~* 'perform[[:space:]]+public[.]lock_purchase_scope'
    or endpoint !~* 'public[.]memberships[^;]*for[[:space:]]+share' then
    raise exception 'Missing organization or membership lock';
  end if;

  -- Exercise composite foreign keys independently of the RPC and RLS.
  for target in select * from (values(foreign_wh,worker),(src,foreign_worker)) as f(wh,uid) loop
    begin
      insert into public.warehouse_access(organization_id,warehouse_id,user_id) values(org,target.wh,target.uid);
      raise exception 'Cross-tenant warehouse or membership FK missing';
    exception when foreign_key_violation then null;
    end;
  end loop;
  if not (select relrowsecurity from pg_class where oid='public.warehouse_access'::regclass)
    or has_any_column_privilege('authenticated','public.warehouse_access','INSERT,UPDATE')
    or has_table_privilege('authenticated','public.warehouse_access','DELETE,TRUNCATE')
    or has_any_column_privilege('anon','public.warehouse_access','SELECT,INSERT,UPDATE')
    or has_table_privilege('anon','public.warehouse_access','DELETE,TRUNCATE') then
    raise exception 'Warehouse access table is not protected';
  end if;
  foreach endpoint in array array['public.set_warehouse_access(uuid,uuid,uuid,boolean)',
    'public.list_warehouse_access(uuid)','public.warehouse_balances(uuid)'] loop
    if has_function_privilege('anon',endpoint,'EXECUTE') then raise exception 'Anonymous RPC: %',endpoint; end if;
  end loop;

  set local role authenticated;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.post_stock_event(org,gen_random_uuid(),src,panel,'receipt',10,'Seed');
  perform public.post_stock_event(org,gen_random_uuid(),src,panel,'transfer',6,'Move',dst);
  perform public.post_stock_event(org,gen_random_uuid(),dst,panel,'reserve',2,'Hold');
  if exists(select from public.list_warehouse_access(org)) then raise exception 'Unexpected default grant'; end if;
  for target in select * from (values(src,inactive),(src,foreign_worker),(foreign_wh,worker),(src,boss)) as f(wh,uid) loop
    begin
      perform public.set_warehouse_access(org,target.wh,target.uid,true);
      raise exception 'Invalid warehouse grant accepted';
    exception when invalid_parameter_value or insufficient_privilege or foreign_key_violation then null;
    end;
  end loop;
  perform set_config('request.jwt.claims',worker_claims,true);
  begin
    if exists(select from public.warehouse_balances(org)) then raise exception 'Default access not empty'; end if;
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.set_warehouse_access(org,dst,worker,true);
  if (select count(*) from public.list_warehouse_access(org)) <> 1
    or not exists(select from public.list_warehouse_access(org) where warehouse_id=dst and user_id=worker)
    then raise exception 'Owner grant listing mismatch'; end if;

  foreach actor in array array[worker,colleague,inactive,foreign_worker,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    begin
      if exists(select from public.list_warehouse_access(org)) then raise exception 'Unauthorized grant listing'; end if;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.set_warehouse_access(org,src,worker,true);
      raise exception 'Unauthorized grant';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.set_warehouse_access(org,dst,worker,false);
      raise exception 'Unauthorized revocation';
    exception when insufficient_privilege then null;
    end;
    if actor <> worker then
      begin
        if exists(select from public.warehouse_balances(org)) then raise exception 'Unauthorized balances'; end if;
      exception when insufficient_privilege then null;
      end;
    end if;
  end loop;

  perform set_config('request.jwt.claims',worker_claims,true);
  select * into strict target from public.warehouse_balances(org);
  if to_jsonb(target) is distinct from jsonb_build_object(
    'warehouse_id',dst,'warehouse_name','Target','variant_id',panel,'sku','P-01',
    'unit','panel','physical',6,'reserved',2) then
    raise exception 'Unexpected columns, prices or incoming transfer balance';
  end if;
  if exists(select from public.products) or exists(select from public.stock_events)
    or exists(select from public.cost_reports) or exists(select from public.order_lines)
    then raise exception 'Count access exposed prices or full ledger'; end if;
  begin
    if exists(select from public.warehouse_access) then raise exception 'Direct grants visible'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_stock_event(org,gen_random_uuid(),dst,panel,'count',9,'Count',null,'Manual count');
    raise exception 'Worker changed physical balance';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_stock_event(org,gen_random_uuid(),dst,panel,'issue',1,'Issue');
    raise exception 'Worker issued stock';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.set_warehouse_access(org,src,worker,true);
  perform set_config('request.jwt.claims',worker_claims,true);
  if (select count(*) from public.warehouse_balances(org)) <> 2
    or not exists(select from public.warehouse_balances(org) where warehouse_id=src and physical=4 and reserved=0)
    then raise exception 'Outgoing transfer or second grant mismatch'; end if;

  -- Deactivation after a grant must immediately invalidate it in the same session.
  reset role;
  update public.memberships set active=false where organization_id=org and user_id=worker;
  set local role authenticated;
  perform set_config('request.jwt.claims',worker_claims,true);
  begin
    if exists(select from public.warehouse_balances(org)) then raise exception 'Inactive worker retained access'; end if;
  exception when insufficient_privilege then null;
  end;
  reset role;
  update public.memberships set active=true where organization_id=org and user_id=worker;
  set local role authenticated;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.set_warehouse_access(org,src,worker,true);
  perform public.set_warehouse_access(org,dst,worker,true);
  perform public.set_warehouse_access(org,dst,worker,false);
  perform set_config('request.jwt.claims',worker_claims,true);
  select * into strict target from public.warehouse_balances(org);
  if target.warehouse_id <> src or target.physical <> 4 then raise exception 'Partial revocation mismatch'; end if;
  perform set_config('request.jwt.claims',owner_claims,true);
  perform public.set_warehouse_access(org,src,worker,false);
  if exists(select from public.list_warehouse_access(org)) then raise exception 'Owner still sees revoked access'; end if;
  perform set_config('request.jwt.claims',worker_claims,true);
  begin
    if exists(select from public.warehouse_balances(org)) then raise exception 'Revoked worker retained access'; end if;
  exception when insufficient_privilege then null;
  end;
end;
$access$;
rollback;
