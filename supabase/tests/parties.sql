-- Sprint 04. Run as administrator in one transaction on the development database.
begin;

do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid();
  both_owner uuid := gen_random_uuid();
  worker_id uuid := gen_random_uuid();
  inactive_id uuid := gen_random_uuid();
  customer_a uuid;
  supplier_a uuid;
  customer_b uuid;
  actor record;
  statement_text text;
  affected bigint;
begin
  insert into auth.users (id) values (owner_a), (both_owner), (worker_id), (inactive_id);
  insert into public.organizations (id, name) values (a, 'Test A'), (b, 'Test B');
  insert into public.memberships (organization_id, user_id, roles, active) values
    (a, owner_a, array['owner'], true),
    (a, both_owner, array['owner'], true),
    (b, both_owner, array['owner'], true),
    (a, worker_id, array['worker'], true),
    (a, inactive_id, array['owner'], false);

  set local role authenticated;
  perform set_config('request.jwt.claims',
    jsonb_build_object('role','authenticated','sub',both_owner)::text, true);

  insert into public.parties (organization_id, kind, code, name)
    values (a, 'customer', 'IŞIK-01', 'Customer A') returning id into strict customer_a;
  insert into public.parties (organization_id, kind, code, name)
    values (a, 'supplier', 'IŞIK-01', 'Supplier A') returning id into strict supplier_a;
  insert into public.parties (organization_id, kind, code, name)
    values (b, 'customer', 'IŞIK-01', 'Customer B') returning id into strict customer_b;

  if not exists (select from public.parties where id = customer_a and active and code_key = 'ışık-01') then
    raise exception 'Expected active customer with Turkish lowercase code';
  end if;
  begin
    insert into public.parties (organization_id, kind, code, name)
      values (a, 'customer', '  ışık-01  ', 'Duplicate');
    raise exception 'Normalized duplicate accepted';
  exception when unique_violation then null;
  end;

  -- Both firms are writable and B has no supplier with this code.
  foreach statement_text in array array[
    format('update public.parties set organization_id = %L where id = %L', b, supplier_a),
    format('update public.parties set code = ''NEW-01'' where id = %L', supplier_a),
    format('update public.parties set kind = ''supplier'' where id = %L', customer_b),
    format('update public.parties set unit = ''adet'' where id = %L', supplier_a),
    format('update public.parties set id = gen_random_uuid() where id = %L', supplier_a),
    format('delete from public.parties where id = %L', supplier_a)
  ] loop
    begin
      execute statement_text;
      get diagnostics affected = row_count;
      if affected <> 0 then raise exception 'Forbidden owner change: %', statement_text; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;

  perform set_config('request.jwt.claims',
    jsonb_build_object('role','authenticated','sub',owner_a)::text, true);
  if (select count(*) from public.parties) <> 2
     or exists (select from public.parties where organization_id <> a) then
    raise exception 'Owner A visibility mismatch';
  end if;
  update public.parties set name = 'Updated', phone = '5550000000', note = 'Test', active = false
    where id = customer_a;
  if not exists (select from public.parties where id = customer_a and name = 'Updated'
                 and phone = '5550000000' and note = 'Test' and active = false) then
    raise exception 'Allowed owner update failed';
  end if;

  for actor in select * from (values
    ('foreign owner', owner_a, b, customer_b),
    ('worker', worker_id, a, supplier_a),
    ('inactive owner', inactive_id, a, supplier_a),
    ('anon', null::uuid, a, supplier_a)
  ) as cases(label, uid, org, target_id) loop
    if actor.uid is null then
      reset role;
      set local role anon;
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    else
      perform set_config('request.jwt.claims',
        jsonb_build_object('role','authenticated','sub',actor.uid)::text, true);
      if auth.uid() is distinct from actor.uid then raise exception 'Invalid test identity'; end if;
    end if;
    foreach statement_text in array array[
      format('select id from public.parties where organization_id = %L', actor.org),
      format('insert into public.parties (organization_id,kind,code,name)
              values (%L,''customer'',''NEW-02'',''Forbidden'')', actor.org),
      format('update public.parties set name = ''Forbidden'' where id = %L', actor.target_id),
      format('delete from public.parties where id = %L', actor.target_id)
    ] loop
      begin
        execute statement_text;
        get diagnostics affected = row_count;
        if affected <> 0 then
          raise exception '% unauthorized access: %', actor.label, statement_text;
        end if;
      exception when insufficient_privilege then null;
      end;
    end loop;
  end loop;
end;
$test$;

rollback;
