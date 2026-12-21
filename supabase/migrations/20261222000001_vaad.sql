-- "ועד הבית" (/vaad): a building committee's books, apart from every family.
-- NOT APPLIED YET: run only after approval. Adds new tables and functions; touches nothing existing.
--
-- Access is by building, never by family: a committee member sees the building's
-- records and nothing of anyone's family; family members see nothing here.

create table public.vaad_buildings (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now()
);

create table public.vaad_members (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.vaad_buildings(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
  user_id uuid references auth.users(id) on delete set null,
  display_name text,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  unique (building_id, email)
);
create index vaad_members_user on public.vaad_members (user_id);

-- One row per item, so two committee members can record payments at the same time.
-- Rows are never erased by the app: "deleted" keeps the history of money records.
create table public.vaad_records (
  building_id uuid not null references public.vaad_buildings(id) on delete cascade,
  kind text not null check (kind in ('account', 'payment', 'expense', 'project', 'project_payment', 'fault', 'fault_note', 'update')),
  id text not null check (char_length(id) between 1 and 160),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 16384),
  deleted boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (building_id, kind, id)
);

alter table public.vaad_buildings enable row level security;
alter table public.vaad_members enable row level security;
alter table public.vaad_records enable row level security;
revoke all on public.vaad_buildings, public.vaad_members, public.vaad_records from public, anon, authenticated;
grant select on public.vaad_buildings, public.vaad_members, public.vaad_records to authenticated;
grant update (name, data) on public.vaad_buildings to authenticated;
grant insert (building_id, email, display_name), delete on public.vaad_members to authenticated;
grant insert (building_id, kind, id, data, deleted), update (building_id, kind, id, data, deleted) on public.vaad_records to authenticated;

-- By user id only: an email is matched once, in vaad_claim, after it was confirmed.
create or replace function nestly_private.vaad_role(p_building uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.vaad_members m
   where m.building_id = p_building and m.user_id = auth.uid()
   order by m.role = 'owner' desc limit 1
$$;
revoke all on function nestly_private.vaad_role(uuid) from public, anon;
grant execute on function nestly_private.vaad_role(uuid) to authenticated;

create policy "committee reads its building" on public.vaad_buildings for select to authenticated
  using (nestly_private.vaad_role(id) is not null);
create policy "committee edits its building" on public.vaad_buildings for update to authenticated
  using (nestly_private.vaad_role(id) is not null) with check (nestly_private.vaad_role(id) is not null);

create policy "committee sees its members" on public.vaad_members for select to authenticated
  using (nestly_private.vaad_role(building_id) is not null);
create policy "owner invites to the committee" on public.vaad_members for insert to authenticated
  with check (nestly_private.vaad_role(building_id) = 'owner' and role = 'member' and user_id is null);
create policy "owner removes from the committee" on public.vaad_members for delete to authenticated
  using (nestly_private.vaad_role(building_id) = 'owner' and role <> 'owner');

create policy "committee reads records" on public.vaad_records for select to authenticated
  using (nestly_private.vaad_role(building_id) is not null);
create policy "committee adds records" on public.vaad_records for insert to authenticated
  with check (nestly_private.vaad_role(building_id) is not null);
create policy "committee edits records" on public.vaad_records for update to authenticated
  using (nestly_private.vaad_role(building_id) is not null)
  with check (nestly_private.vaad_role(building_id) is not null);

create or replace function nestly_private.vaad_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function nestly_private.vaad_stamp() from public, anon, authenticated;
create trigger vaad_records_stamp before insert or update on public.vaad_records
  for each row execute function nestly_private.vaad_stamp();

-- Accepts invitations sent to this confirmed address, and says what this person may do here.
create or replace function public.vaad_claim()
returns table (buildings integer, can_create boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  if auth.uid() is null then
    return;
  end if;
  select lower(u.email) into v_email
    from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is not null then
    update public.vaad_members m
       set user_id = auth.uid(),
           display_name = coalesce(m.display_name, auth.jwt() -> 'user_metadata' ->> 'full_name')
     where m.email = v_email and m.user_id is null;
  end if;
  return query select
    (select count(*)::integer from public.vaad_members m where m.user_id = auth.uid()),
    v_email is not null and nestly_private.is_app_admin();
end;
$$;

-- Opening a building is for app admins only, so the page stays closed to everyone else.
create or replace function public.vaad_create_building(p_name text, p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_email text;
begin
  select lower(u.email) into v_email
    from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null or not nestly_private.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  insert into public.vaad_buildings (name, data) values (btrim(p_name), p_data) returning id into v_id;
  insert into public.vaad_members (building_id, email, user_id, display_name, role)
  values (v_id, v_email, auth.uid(), auth.jwt() -> 'user_metadata' ->> 'full_name', 'owner');
  return v_id;
end;
$$;

revoke all on function public.vaad_claim() from public, anon;
revoke all on function public.vaad_create_building(text, jsonb) from public, anon;
grant execute on function public.vaad_claim() to authenticated;
grant execute on function public.vaad_create_building(text, jsonb) to authenticated;
