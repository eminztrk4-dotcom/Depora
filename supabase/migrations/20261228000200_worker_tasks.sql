alter table public.work_orders
  add column worker_id uuid references auth.users(id),
  add column task_state text not null default 'idle' check (task_state in ('idle','running','paused','finished')),
  add column running_since timestamptz,
  add column elapsed interval not null default interval '0' check (elapsed >= interval '0'),
  add check ((task_state = 'running') = (running_since is not null)),
  add check (task_state = 'idle' or worker_id is not null);

-- A person can run only one timer, even with memberships in different firms.
create unique index work_orders_one_running_worker on public.work_orders(worker_id)
  where task_state = 'running';
create index work_orders_worker_idx on public.work_orders (worker_id,organization_id);

create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  request_id uuid not null,
  work_id uuid not null,
  worker_id uuid not null references auth.users(id),
  action text not null check (action in ('assign','begin','pause','resume','finish','good','scrap','rework','issue')),
  quantity integer,
  note text,
  created_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  unique (organization_id, request_id),
  foreign key (organization_id, work_id) references public.work_orders(organization_id, id)
);
create index task_events_work_idx on public.task_events (organization_id,work_id,created_at desc);
create index task_events_worker_idx on public.task_events (worker_id);
create index task_events_actor_idx on public.task_events (created_by);
alter table public.task_events enable row level security;
revoke all on public.task_events from public, anon, authenticated;
grant select on public.task_events to authenticated;
create policy task_history_owner on public.task_events for select to authenticated using (
  organization_id in (select organization_id from public.memberships
    where user_id = (select auth.uid()) and active and 'owner' = any(roles))
);

create function public.list_work_team(p_organization_id uuid)
returns table(user_id uuid) language sql stable security definer set search_path = ''
as $$
  select w.user_id from public.memberships w
  where w.organization_id = p_organization_id and w.active and 'worker' = any(w.roles)
    and exists (select 1 from public.memberships m where m.organization_id = p_organization_id
      and m.user_id = auth.uid() and m.active and 'owner' = any(m.roles))
  order by w.user_id
$$;

create function public.list_tasks(p_organization_id uuid)
returns table(work_id uuid,batch_id uuid,name text,position_no int,target int,started int,good int,
  scrap int,rework int,worker_id uuid,state text,minutes numeric,issue text)
language sql volatile security definer set search_path = ''
as $$
  select w.id,w.batch_id,w.name,w.position,w.target,e.started,e.good,t.scrap,t.rework,
    w.worker_id,w.task_state,
    extract(epoch from (w.elapsed + greatest(interval '0', clock_timestamp() - w.running_since))) / 60,
    (select i.note from public.task_events i where i.organization_id = w.organization_id
      and i.work_id = w.id and i.action = 'issue' order by i.created_at desc limit 1)
  from public.work_orders w
  join public.memberships m on m.organization_id = w.organization_id and m.user_id = auth.uid() and m.active
  cross join lateral (
    select coalesce(sum(x.quantity) filter (where x.kind = 'start'),0)::int started,
           coalesce(sum(x.quantity) filter (where x.kind = 'good'),0)::int good
    from public.work_events x where x.organization_id = w.organization_id and x.work_order_id = w.id
  ) e
  cross join lateral (
    select coalesce(sum(x.quantity) filter (where x.action = 'scrap'),0)::int scrap,
           coalesce(sum(x.quantity) filter (where x.action = 'rework'),0)::int rework
    from public.task_events x where x.organization_id = w.organization_id and x.work_id = w.id
  ) t
  where w.organization_id = p_organization_id
    and ('owner' = any(m.roles) or ('worker' = any(m.roles) and w.worker_id = m.user_id))
  order by w.batch_id,w.position
$$;

create function public.assign_task(p_organization_id uuid,p_work_id uuid,p_worker_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  task public.work_orders%rowtype;
begin
  perform public.lock_purchase_scope(p_organization_id);
  perform 1 from public.memberships m where m.organization_id = p_organization_id
    and m.user_id = p_worker_id and m.active and 'worker' = any(m.roles) for share;
  if not found then
    raise exception 'Aktif işçi gerekli.' using errcode = '22023';
  end if;
  select * into task from public.work_orders where organization_id = p_organization_id and id = p_work_id for update;
  if not found then
    raise exception 'İş emri bulunamadı.' using errcode = '22023';
  end if;
  if task.worker_id = p_worker_id then return; end if;
  if task.task_state in ('running','paused') then
    raise exception 'Önce açık oturumu bitirin.' using errcode = '22023';
  end if;
  update public.work_orders set worker_id = p_worker_id, task_state = 'idle' where id = task.id;
  insert into public.task_events (organization_id,request_id,work_id,worker_id,action,created_at,created_by)
    values (p_organization_id,gen_random_uuid(),task.id,p_worker_id,'assign',clock_timestamp(),auth.uid());
end;
$$;

-- Only a matching worker log may create a good event after assignment.
-- The original owner RPC remains available for starts and unassigned work.
create function public.guard_assigned_good() returns trigger language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from public.work_orders w where w.organization_id = new.organization_id
      and w.id = new.work_order_id and w.worker_id is not null)
    and not exists (select 1 from public.task_events t where t.id = new.id
      and t.organization_id = new.organization_id and t.work_id = new.work_order_id
      and t.action = 'good' and t.quantity = new.quantity and t.worker_id = new.created_by) then
    raise exception 'Atanan işin sağlam bildirimi işçi oturumundan yapılmalıdır.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_assigned_good() from public, anon, authenticated;
create trigger assigned_good before insert on public.work_events for each row
  when (new.kind = 'good') execute function public.guard_assigned_good();

create function public.log_task(p_organization_id uuid,p_request_id uuid,p_work_id uuid,
  p_action text,p_quantity integer,p_note text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  prior public.task_events%rowtype;
  task public.work_orders%rowtype;
  remaining bigint;
  at_time timestamptz;
  event_id uuid;
begin
  perform 1 from public.memberships m where m.organization_id = p_organization_id
    and m.user_id = actor and m.active and 'worker' = any(m.roles) for share;
  if not found then
    raise exception 'Aktif işçi gerekli.' using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') = 'repeatable read' then
    raise exception 'İş bildirimi READ COMMITTED veya SERIALIZABLE gerektirir.' using errcode = '25000';
  end if;
  perform 1 from public.organizations where id = p_organization_id for no key update;
  select * into task from public.work_orders where organization_id = p_organization_id
    and id = p_work_id and worker_id = actor for update;
  if not found then
    raise exception 'Görev size atanmamış.' using errcode = '42501';
  end if;

  select * into prior from public.task_events where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if (prior.worker_id,prior.work_id,prior.action,prior.quantity,prior.note)
        is distinct from (actor,p_work_id,p_action,p_quantity,p_note) or prior.action = 'assign' then
      raise exception 'İş bildirimi farklı içerikle tekrarlanamaz.' using errcode = '22023';
    end if;
    return prior.id;
  end if;

  select coalesce(sum(case when kind = 'start' then quantity else -quantity end),0)
    into remaining from public.work_events where organization_id = p_organization_id and work_order_id = p_work_id;
  remaining := remaining - (select coalesce(sum(quantity),0) from public.task_events
    where organization_id = p_organization_id and work_id = p_work_id and action in ('scrap','rework'));

  at_time := clock_timestamp();
  if p_action in ('good','scrap','rework') then
    if task.task_state <> 'running' or p_quantity is null or p_quantity <= 0 or p_quantity > remaining then
      raise exception 'Çalışan oturum ve yeterli açık miktar gerekli.' using errcode = '22023';
    end if;
  elsif p_action in ('begin','resume') then
    if (p_action = 'begin' and (task.task_state not in ('idle','finished') or remaining <= 0))
       or (p_action = 'resume' and task.task_state <> 'paused') then
      raise exception 'Oturum başlatılamaz.' using errcode = '22023';
    end if;
    if exists (select 1 from public.work_orders where worker_id = actor and task_state = 'running') then
      raise exception 'Önce çalışan işi duraklatın.' using errcode = '22023';
    end if;
    update public.work_orders set task_state = 'running', running_since = at_time where id = task.id;
  elsif p_action in ('pause','finish') then
    if task.task_state <> 'running' and not (p_action = 'finish' and task.task_state = 'paused') then
      raise exception 'Açık oturum gerekli.' using errcode = '22023';
    end if;
    update public.work_orders set
      elapsed = elapsed + greatest(interval '0', at_time - running_since),
      running_since = null, task_state = case when p_action = 'pause' then 'paused' else 'finished' end
      where id = task.id;
  elsif p_action = 'issue' then
    if p_note is null or p_note !~ '[^[:space:]]' then
      raise exception 'Sorun açıklaması gerekli.' using errcode = '22023';
    end if;
  else
    raise exception 'Geçersiz işlem.' using errcode = '22023';
  end if;

  insert into public.task_events (organization_id,request_id,work_id,worker_id,action,quantity,note,created_at,created_by)
    values (p_organization_id,p_request_id,p_work_id,actor,p_action,p_quantity,p_note,at_time,actor)
    returning id into event_id;
  if p_action = 'good' then
    insert into public.work_events (id,organization_id,request_id,work_order_id,kind,quantity,created_at,created_by)
      values (event_id,p_organization_id,gen_random_uuid(),p_work_id,'good',p_quantity,at_time,actor);
  end if;
  return event_id;
end;
$$;
revoke all on function public.list_work_team(uuid) from public, anon, authenticated;
grant execute on function public.list_work_team(uuid) to authenticated;
revoke all on function public.list_tasks(uuid) from public, anon, authenticated;
grant execute on function public.list_tasks(uuid) to authenticated;
revoke all on function public.assign_task(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.assign_task(uuid,uuid,uuid) to authenticated;
revoke all on function public.log_task(uuid,uuid,uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.log_task(uuid,uuid,uuid,text,integer,text) to authenticated;
