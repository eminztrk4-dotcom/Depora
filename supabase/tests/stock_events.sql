-- Sprint 07. Sequential acceptance in a single connection, not a race test.
begin;
do $stock$
declare
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  second_owner uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  actor uuid;
  branch_a uuid := gen_random_uuid();
  branch_b uuid := gen_random_uuid();
  src uuid := gen_random_uuid();
  dst uuid := gen_random_uuid();
  third uuid := gen_random_uuid();
  foreign_wh uuid := gen_random_uuid();
  product uuid;
  panel uuid;
  ids jsonb;
  fixture record;
  receipt_key uuid := gen_random_uuid();
  transfer_key uuid := gen_random_uuid();
  reserve_key uuid := gen_random_uuid();
  receipt_id uuid;
  transfer_id uuid;
  partial_id uuid;
  event_id uuid;
  invalid record;
  prior_count bigint;
begin
  insert into auth.users(id) values(owner_id),(second_owner),(worker_id),(inactive_id),(outsider);
  insert into public.organizations(id,name) values(org,'Stock A'),(other_org,'Stock B');
  insert into public.memberships(organization_id,user_id,roles,active) values
    (org,owner_id,array['owner'],true),(org,second_owner,array['owner'],true),
    (org,worker_id,array['worker'],true),(org,inactive_id,array['owner'],false),
    (other_org,outsider,array['owner'],true);
  insert into public.branches(id,organization_id,name) values(branch_a,org,'A'),(branch_b,other_org,'B');
  insert into public.warehouses(id,organization_id,branch_id,name) values
    (src,org,branch_a,'Source'),(dst,org,branch_a,'Target'),(third,org,branch_a,'Third'),
    (foreign_wh,other_org,branch_b,'Foreign');
  for fixture in select * from (values
    (org,'adet'),(org,'panel'),(org,'paket'),(org,'kg'),(org,'m'),(org,'m2'),
    (org,'off'),(other_org,'foreign')
  ) as f(tenant,code) loop
    insert into public.products(organization_id,code,name,kind,unit,active)
      values(fixture.tenant,fixture.code,fixture.code,'raw',
        case when fixture.code in ('off','foreign') then 'adet' else fixture.code end,
        fixture.code <> 'off') returning id into product;
    insert into public.variants(organization_id,product_id,sku,label)
      values(fixture.tenant,product,fixture.code,fixture.code);
  end loop;
  select jsonb_object_agg(sku,id) into ids from public.variants where organization_id in (org,other_org);
  panel := (ids->>'panel')::uuid;

  -- Structural guard only. A second connection is needed to prove lock contention.
  if pg_get_functiondef(coalesce(to_regprocedure('public.post_stock_event_internal(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)'), 'public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)'::regprocedure))
    !~* 'from[[:space:]]+public[.]variants[^;]*for[[:space:]]+(no[[:space:]]+key[[:space:]]+)?update' then
    raise exception 'Missing variant write lock';
  end if;

  set local role anon;
  if has_function_privilege(current_user,
    'public.post_stock_event(uuid,uuid,uuid,uuid,text,numeric,text,uuid,text)','execute')
    or has_any_column_privilege(current_user,'public.stock_events','SELECT,INSERT,UPDATE')
    or has_table_privilege(current_user,'public.stock_events','DELETE') then
    raise exception 'Anonymous stock access';
  end if;
  reset role;
  set local role authenticated;
  if has_any_column_privilege(current_user,'public.stock_events','INSERT,UPDATE')
     or has_table_privilege(current_user,'public.stock_events','DELETE,TRUNCATE') then
    raise exception 'Direct ledger mutation permitted';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true);

  -- ST-02: same key and payload return the original movement.
  receipt_id := public.post_stock_event(org,receipt_key,src,panel,'receipt',4,'R1');
  if public.post_stock_event(org,receipt_key,src,panel,'receipt',4,'R1') is distinct from receipt_id
     or (select count(*) from public.stock_events) <> 1
     or not exists(select from public.stock_events where id=receipt_id and request_id=receipt_key
       and organization_id=org and warehouse_id=src and variant_id=panel and created_by=owner_id
       and created_at is not null and physical_delta=4 and reserved_delta=0) then
    raise exception 'ST-02 receipt replay or audit mismatch';
  end if;
  perform public.post_stock_event(org,gen_random_uuid(),src,panel,'receipt',6,'R2');

  -- ST-01: two owners reserve 8 each from 10, then a third request gets zero.
  event_id := public.post_stock_event(org,gen_random_uuid(),src,panel,'reserve',8,'A');
  if not exists(select from public.stock_events where id=event_id and reserved_delta=8 and physical_delta=0)
    then raise exception 'ST-01 first reservation'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',second_owner)::text,true);
  partial_id := public.post_stock_event(org,reserve_key,src,panel,'reserve',8,'B');
  event_id := public.post_stock_event(org,gen_random_uuid(),src,panel,'reserve',1,'C');
  if not exists(select from public.stock_events where id=partial_id and reserved_delta=2
      and quantity-reserved_delta=6 and created_by=second_owner)
    or not exists(select from public.stock_events where id=event_id and reserved_delta=0)
    or (select sum(reserved_delta) from public.stock_events) <> 10 then
    raise exception 'ST-01 partial or zero allocation';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true);
  select count(*) into prior_count from public.stock_events;
  for invalid in
    select * from (values
      ('changed quantity',receipt_key,src,panel,'receipt',5,'R1',null::uuid,null::text),
      ('changed reference',receipt_key,src,panel,'receipt',4,'R3',null,null),
      ('reserved issue',gen_random_uuid(),src,panel,'issue',1,'I',null,null),
      ('reserved move',gen_random_uuid(),src,panel,'transfer',1,'T',dst,null),
      ('reserved count',gen_random_uuid(),src,panel,'count',9,'C',null,'Recount'),
      ('missing reason',gen_random_uuid(),src,panel,'count',11,'C',null,' '),
      ('blank ref',gen_random_uuid(),src,panel,'receipt',1,' ',null,null),
      ('over release',gen_random_uuid(),src,panel,'release',3,'B',null,null),
      ('wrong ref',gen_random_uuid(),src,panel,'release',1,'X',null,null),
      ('wrong warehouse',gen_random_uuid(),dst,panel,'release',1,'A',null,null),
      ('wrong variant',gen_random_uuid(),src,(ids->>'adet')::uuid,'release',1,'A',null,null),
      ('foreign warehouse',gen_random_uuid(),foreign_wh,panel,'receipt',1,'R',null,null),
      ('foreign variant',gen_random_uuid(),src,(ids->>'foreign')::uuid,'receipt',1,'R',null,null),
      ('inactive',gen_random_uuid(),src,(ids->>'off')::uuid,'receipt',1,'R',null,null)
    ) as cases(label,key_id,wh,v,k,q,ref,target,why)
    union all select 'precision ' || s,gen_random_uuid(),src,(ids->>s)::uuid,'receipt',
      case when s in ('adet','panel','paket') then 1.5 else 1.0001 end,'R',null,null
      from unnest(array['adet','panel','paket','kg','m','m2']) t(s)
  loop
    begin
      perform public.post_stock_event(org,invalid.key_id,invalid.wh,invalid.v,invalid.k,
        invalid.q,invalid.ref,invalid.target,invalid.why);
      raise exception 'Accepted invalid stock operation: %',invalid.label;
    exception when insufficient_privilege or invalid_parameter_value or check_violation
      or unique_violation or no_data_found or foreign_key_violation then null;
    end;
  end loop;
  if (select count(*) from public.stock_events) <> prior_count then raise exception 'Partial write'; end if;
  event_id := public.post_stock_event(org,gen_random_uuid(),src,panel,'release',6,'A');
  if not exists(select from public.stock_events where id=event_id and reserved_delta=-6 and physical_delta=0)
    then raise exception 'Release delta'; end if;

  -- ST-03: invalid target with enough stock, then retry the same key successfully.
  foreach actor in array array[src,foreign_wh] loop
    begin
      perform public.post_stock_event(org,transfer_key,src,panel,'transfer',6,'T',actor);
      raise exception 'Invalid destination accepted';
    exception when insufficient_privilege or invalid_parameter_value or check_violation
      or no_data_found or foreign_key_violation then null;
    end;
  end loop;
  if (select sum(physical_delta) from public.stock_events) <> 10
    or exists(select from public.stock_events where request_id=transfer_key) then
    raise exception 'ST-03 failed transfer changed stock';
  end if;
  transfer_id := public.post_stock_event(org,transfer_key,src,panel,'transfer',6,'T',dst);
  if public.post_stock_event(org,transfer_key,src,panel,'transfer',6,'T',dst) is distinct from transfer_id
    or (select count(*) from public.stock_events where request_id=transfer_key) <> 1
    or not exists(select from public.stock_events where id=transfer_id and physical_delta=-6
      and destination_id=dst and warehouse_id=src and reserved_delta=0) then
    raise exception 'ST-03 transfer replay';
  end if;
  event_id := public.post_stock_event(org,gen_random_uuid(),dst,panel,'issue',2,'I');
  if not exists(select from public.stock_events where id=event_id and physical_delta=-2)
    then raise exception 'Destination issue'; end if;
  event_id := public.post_stock_event(org,gen_random_uuid(),dst,panel,'count',0,'C',null,'Empty');
  if not exists(select from public.stock_events where id=event_id and physical_delta=-4 and reason='Empty')
    then raise exception 'Destination count must include inbound transfer'; end if;
  perform public.post_stock_event(org,gen_random_uuid(),src,panel,'count',10,'C',null,'Restock');
  begin
    perform public.post_stock_event(org,transfer_key,src,panel,'transfer',6,'T',third);
    raise exception 'Changed transfer destination accepted';
  exception when invalid_parameter_value or unique_violation or check_violation then null;
  end;
  begin
    perform public.post_stock_event(org,gen_random_uuid(),src,panel,'release',3,'A');
    raise exception 'Already released units reused';
  exception when invalid_parameter_value then null;
  end;
  for fixture in select unnest(array['kg','m','m2']) as unit_code loop
    event_id := public.post_stock_event(org,gen_random_uuid(),src,
      (ids->>fixture.unit_code)::uuid,'receipt',1.125,'Decimal');
    if not exists(select from public.stock_events where id=event_id and physical_delta=1.125) then
      raise exception 'Three decimal precision lost for %',fixture.unit_code;
    end if;
  end loop;
  foreach actor in array array[worker_id,inactive_id,outsider] loop
    perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
    if exists(select from public.stock_events) then raise exception 'Unauthorized ledger visibility'; end if;
    begin
      perform public.post_stock_event(org,receipt_key,src,panel,'receipt',4,'R1');
      raise exception 'Unauthorized replay';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.post_stock_event(org,gen_random_uuid(),src,panel,'receipt',1,'R');
      raise exception 'Unauthorized receipt';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$stock$;
rollback;
