create table public.parties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('customer', 'supplier')),
  code text not null,
  code_key text generated always as (
    lower(translate(btrim(code, E' \t\n\r\f\013'), 'IİÇĞÖŞÜ', 'ıiçğöşü'))
  ) stored not null check (code_key <> ''),
  name text not null check (btrim(name, E' \t\n\r\f\013') <> ''),
  phone text,
  unit text,
  note text,
  active boolean not null default true,
  unique (organization_id, kind, code_key)
);

alter table public.parties enable row level security;

revoke all privileges on public.parties from public, anon, authenticated;
grant select on public.parties to authenticated;
grant insert (organization_id, kind, code, name, phone, unit, note, active)
  on public.parties to authenticated;
grant update (name, phone, note, active) on public.parties to authenticated;

create policy parties_select_owner on public.parties
  for select to authenticated
  using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

create policy parties_insert_owner on public.parties
  for insert to authenticated
  with check (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));

create policy parties_update_owner on public.parties
  for update to authenticated
  using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ))
  with check (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles)
  ));
