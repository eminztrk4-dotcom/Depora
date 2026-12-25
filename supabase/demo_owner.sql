-- Yalnız Depora-Dev. NULL yerine Auth panelinde doğrulanan kullanıcı UUID değerini yaz.
-- Örnek: hedef uuid := '...'; Gerçek değeri dosyaya kaydetme.
do $setup$
declare
  hedef uuid := null;
  firma uuid;
  merkez uuid;
begin
  if hedef is null then
    raise exception 'Önce doğrulanmış test hesabının UUID değerini belirtin';
  end if;
  perform 1 from auth.users where id = hedef and email_confirmed_at is not null
    and deleted_at is null for update;
  if not found or exists (select from public.memberships where user_id = hedef) then
    raise exception 'Hesap bulunamadı, doğrulanmamış veya zaten üyeliği var';
  end if;
  insert into public.organizations(name) values ('Örnek Mobilya') returning id into firma;
  insert into public.branches(organization_id,name) values (firma,'Merkez') returning id into merkez;
  insert into public.warehouses(organization_id,branch_id,name) values (firma,merkez,'Ana Depo');
  insert into public.memberships(organization_id,user_id,roles,active)
    values (firma,hedef,array['owner'],true);
end;
$setup$;
