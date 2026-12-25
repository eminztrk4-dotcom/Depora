create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '')
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (btrim(name) <> ''),
  unique (organization_id, id)
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  branch_id uuid not null,
  name text not null check (btrim(name) <> ''),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id)
);

create index warehouses_organization_branch_idx
  on public.warehouses (organization_id, branch_id);

create table public.memberships (
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references auth.users(id),
  roles text[] not null check (
    cardinality(roles) > 0 and array_ndims(roles) = 1
    and roles <@ array['owner', 'worker']::text[]
  ),
  active boolean not null default false,
  primary key (organization_id, user_id)
);

create index memberships_user_organization_idx
  on public.memberships (user_id, organization_id);

alter table public.organizations enable row level security;
alter table public.branches enable row level security;
alter table public.warehouses enable row level security;
alter table public.memberships enable row level security;

revoke all privileges on public.organizations, public.branches,
  public.warehouses, public.memberships from public, anon, authenticated;
grant select on public.organizations, public.branches,
  public.warehouses, public.memberships to authenticated;

create policy memberships_read_self on public.memberships
  for select to authenticated
  using (active and user_id = (select auth.uid()));

create policy organizations_read_member on public.organizations
  for select to authenticated
  using (id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active
  ));

create policy branches_read_owner on public.branches
  for select to authenticated
  using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active
      and 'owner' = any(m.roles)
  ));

create policy warehouses_read_owner on public.warehouses
  for select to authenticated
  using (organization_id in (
    select m.organization_id from public.memberships m
    where m.user_id = (select auth.uid()) and m.active
      and 'owner' = any(m.roles)
  ));
