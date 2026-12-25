-- YT-01 / YT-03. Geliştirme veritabanında yönetici olarak tek işlemde çalıştır.
begin;

do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ba uuid := gen_random_uuid();
  bb uuid := gen_random_uuid();
  wa uuid := gen_random_uuid();
  wb uuid := gen_random_uuid();
  patron uuid := gen_random_uuid();
  pasif uuid := gen_random_uuid();
  isci uuid := gen_random_uuid();
  cift uuid := gen_random_uuid();
  senaryo record;
  komut text;
  etkilenen bigint;
begin
  insert into auth.users (id) values (patron), (pasif), (isci), (cift);
  insert into public.organizations (id, name) values (a, 'Test A'), (b, 'Test B');
  insert into public.branches (id, organization_id, name)
    values (ba, a, 'Şube A'), (bb, b, 'Şube B');
  insert into public.warehouses (id, organization_id, branch_id, name)
    values (wa, a, ba, 'Depo A'), (wb, b, bb, 'Depo B');
  insert into public.memberships (organization_id, user_id, roles, active) values
    (a, patron, array['owner'], true),
    (a, pasif, array['owner'], false),
    (b, isci, array['worker'], true),
    (a, cift, array['worker'], true),
    (b, cift, array['owner'], true);

  -- Yetki reddi, eksik yabancı anahtar denetimini gizlemesin.
  begin
    insert into public.warehouses (id, organization_id, branch_id, name)
      values (gen_random_uuid(), a, bb, 'Çapraz depo');
    raise exception 'A deposu B şubesine bağlandı';
  exception when foreign_key_violation then
    null;
  end;

  set local role anon;
  foreach komut in array array['organizations','memberships','branches','warehouses'] loop
    if has_table_privilege(current_user, 'public.' || komut, 'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Anonim tablo erişimi açık: %', komut;
    end if;
  end loop;
  reset role;
  set local role authenticated;
  for senaryo in
    select * from (values
      ('owner', patron, array[a], array[ba], array[wa]),
      ('pasif', pasif, '{}'::uuid[], '{}'::uuid[], '{}'::uuid[]),
      ('worker', isci, array[b], '{}'::uuid[], '{}'::uuid[]),
      ('çift', cift, array[a,b], array[bb], array[wb])
    ) as t(etiket, uid, firmalar, subeler, depolar)
  loop
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', senaryo.uid, 'role', 'authenticated')::text, true);
    if current_user <> 'authenticated' or auth.uid() is distinct from senaryo.uid then
      raise exception '% kimliği kurulamadı', senaryo.etiket;
    end if;

    if (select count(*) from public.organizations) <> cardinality(senaryo.firmalar)
       or exists (select from public.organizations where id <> all(senaryo.firmalar)) then
      raise exception '% firma erişimi hatalı', senaryo.etiket;
    end if;
    if (select count(*) from public.memberships) <> cardinality(senaryo.firmalar)
       or exists (select from public.memberships where user_id <> senaryo.uid
                  or not active or organization_id <> all(senaryo.firmalar)) then
      raise exception '% aktif kişisel üyelik erişimi hatalı', senaryo.etiket;
    end if;
    if (select count(*) from public.branches) <> cardinality(senaryo.subeler)
       or exists (select from public.branches where id <> all(senaryo.subeler)) then
      raise exception '% şube erişimi hatalı', senaryo.etiket;
    end if;
    if (select count(*) from public.warehouses) <> cardinality(senaryo.depolar)
       or exists (select from public.warehouses where id <> all(senaryo.depolar)) then
      raise exception '% depo erişimi hatalı', senaryo.etiket;
    end if;

    foreach komut in array array[
      format('insert into public.memberships (organization_id,user_id,roles,active)
              values (%L,%L,array[''owner''],true)', b, patron),
      format('update public.memberships set roles = array[''owner'']
              where user_id = %L and organization_id = %L', isci, b),
      format('update public.organizations set name = ''İzinsiz'' where id = %L', b),
      format('insert into public.branches (id,organization_id,name)
              values (gen_random_uuid(),%L,''İzinsiz'')', b),
      format('delete from public.warehouses where id = %L', wb)
    ] loop
      begin
        execute komut;
        get diagnostics etkilenen = row_count;
        if etkilenen <> 0 then
          raise exception '% izinsiz yazdı: %', senaryo.etiket, komut;
        end if;
      exception when insufficient_privilege then
        null;
      end;
    end loop;
  end loop;
end;
$test$;

rollback;

