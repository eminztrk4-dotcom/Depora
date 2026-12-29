create table public.cost_reports (
  id uuid primary key,
  organization_id uuid not null,
  line_id uuid not null,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (organization_id, line_id) references public.order_lines(organization_id, id)
);

create index cost_reports_line_history_idx
  on public.cost_reports (organization_id, line_id, created_at desc);

alter table public.cost_reports enable row level security;
revoke all on public.cost_reports from public, anon, authenticated;
grant select on public.cost_reports to authenticated;
grant insert (id, organization_id, line_id, snapshot) on public.cost_reports to authenticated;

create policy cost_reports_read_owner on public.cost_reports
  for select to authenticated using (
    organization_id in (select m.organization_id from public.memberships m
      where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles))
  );

create policy cost_reports_insert_owner on public.cost_reports
  for insert to authenticated with check (
    organization_id in (select m.organization_id from public.memberships m
      where m.user_id = (select auth.uid()) and m.active and 'owner' = any(m.roles))
  );
