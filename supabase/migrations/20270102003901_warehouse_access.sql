create table public.warehouse_access (
  organization_id uuid not null,
  warehouse_id uuid not null,
  user_id uuid not null,
  primary key (organization_id, warehouse_id, user_id),
  foreign key (organization_id, warehouse_id)
    references public.warehouses(organization_id, id) on delete cascade,
  foreign key (organization_id, user_id)
    references public.memberships(organization_id, user_id) on delete cascade
);

create index warehouse_access_member_idx
  on public.warehouse_access (organization_id, user_id, warehouse_id);

-- No direct client access. Only the scoped functions below expose data.
alter table public.warehouse_access enable row level security;
revoke all on public.warehouse_access from public, anon, authenticated;

create function public.set_warehouse_access(
  p_organization_id uuid, p_warehouse_id uuid, p_user_id uuid, p_enabled boolean
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  -- Verify active ownership and serialize grants and revocations per organization.
  perform public.lock_purchase_scope(p_organization_id);
  if p_enabled is null or p_user_id is null then
    raise exception 'Çalışan ve izin durumu gerekli.' using errcode = '22023';
  end if;
  perform 1 from public.warehouses w
    where w.organization_id = p_organization_id and w.id = p_warehouse_id for key share;
  if not found then
    raise exception 'Depo bulunamadı.' using errcode = '22023';
  end if;

  if p_enabled then
    perform 1 from public.memberships m
      where m.organization_id = p_organization_id and m.user_id = p_user_id
        and m.active and 'worker' = any(m.roles) for share;
    if not found then
      raise exception 'Aktif işçi üyeliği gerekli.' using errcode = '22023';
    end if;
    insert into public.warehouse_access (organization_id, warehouse_id, user_id)
      values (p_organization_id, p_warehouse_id, p_user_id) on conflict do nothing;
  else
    -- Revocation must still work after a role change or deactivation.
    delete from public.warehouse_access a
      where a.organization_id = p_organization_id and a.warehouse_id = p_warehouse_id
        and a.user_id = p_user_id;
  end if;
end;
$$;

create function public.list_warehouse_access(p_organization_id uuid)
returns table(warehouse_id uuid, user_id uuid)
language sql stable security definer set search_path = ''
as $$
  select a.warehouse_id, a.user_id from public.warehouse_access a
  where a.organization_id = p_organization_id and exists (
    select 1 from public.memberships m
    where m.organization_id = a.organization_id and m.user_id = auth.uid()
      and m.active and 'owner' = any(m.roles)
  )
  order by a.warehouse_id, a.user_id
$$;

create function public.warehouse_balances(p_organization_id uuid)
returns table(warehouse_id uuid, warehouse_name text, variant_id uuid, sku text,
              unit text, physical numeric, reserved numeric)
language sql stable security definer set search_path = ''
as $$
  with allowed as (
    select a.organization_id, a.warehouse_id, w.name
    from public.warehouse_access a
    join public.memberships m on m.organization_id = a.organization_id and m.user_id = a.user_id
    join public.warehouses w on w.organization_id = a.organization_id and w.id = a.warehouse_id
    where a.organization_id = p_organization_id and a.user_id = auth.uid()
      and m.active and 'worker' = any(m.roles)
  ), movements as (
    select a.warehouse_id, a.name, e.variant_id, e.physical_delta, e.reserved_delta
    from allowed a join public.stock_events e
      on e.organization_id = a.organization_id and e.warehouse_id = a.warehouse_id
    union all
    -- The destination gets the transferred quantity without the source reservation.
    select a.warehouse_id, a.name, e.variant_id, e.quantity, 0::numeric
    from allowed a join public.stock_events e
      on e.organization_id = a.organization_id and e.destination_id = a.warehouse_id
    where e.kind = 'transfer'
  )
  select b.warehouse_id, b.name, b.variant_id, v.sku, p.unit,
         sum(b.physical_delta), sum(b.reserved_delta)
  from movements b
  join public.variants v on v.organization_id = p_organization_id and v.id = b.variant_id
  join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
  group by b.warehouse_id, b.name, b.variant_id, v.sku, p.unit
  order by b.name, b.warehouse_id, v.sku, b.variant_id
$$;

revoke all on function public.set_warehouse_access(uuid,uuid,uuid,boolean),
  public.list_warehouse_access(uuid), public.warehouse_balances(uuid) from public, anon, authenticated;
grant execute on function public.set_warehouse_access(uuid,uuid,uuid,boolean),
  public.list_warehouse_access(uuid), public.warehouse_balances(uuid) to authenticated;
