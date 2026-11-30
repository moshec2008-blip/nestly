-- Nestly family sync: one family space, members invited by email, and a
-- key/value store that mirrors the app's scoped local storage keys.
-- Every read and write is enforced by Row Level Security.

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  email text not null,
  user_id uuid references auth.users(id) on delete set null,
  display_name text,
  role text not null default 'member' check (role in ('owner', 'member')),
  -- module -> 'none' | 'view' | 'edit'. Missing module means 'edit'.
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (family_id, email)
);

create index family_members_email_idx on public.family_members (lower(email));
create index family_members_user_idx on public.family_members (user_id);

create table public.family_state (
  family_id uuid not null references public.families(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (family_id, key)
);

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_state enable row level security;

-- Which permission module a storage key belongs to.
create or replace function public.nestly_key_module(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_key like 'beit-cohen-shor-finance%' or p_key = 'beit-cohen-shor-receipt-documents' then 'finance'
    when p_key = 'beit-cohen-shor-family-tasks' then 'tasks'
    when p_key = 'beit-cohen-shor-shopping-items' then 'shopping'
    when p_key = 'beit-cohen-shor-health-records' then 'health'
    when p_key = 'beit-cohen-shor-documents' then 'documents'
    when p_key = 'beit-cohen-shor-vehicle-records' or p_key like 'nestly-vehicle-%' then 'vehicles'
    when p_key in ('beit-cohen-shor-family-records', 'nestly-family-tree', 'beit-cohen-shor-birthdays') then 'family'
    when p_key = 'beit-cohen-shor-permissions' then 'permissions'
    else 'general'
  end
$$;

-- Current user's membership row for a family (matched by user id or email).
create or replace function public.nestly_my_membership(p_family_id uuid)
returns public.family_members
language sql
stable
security definer
set search_path = ''
as $$
  select m.*
  from public.family_members m
  where m.family_id = p_family_id
    and (
      m.user_id = auth.uid()
      or lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  limit 1
$$;

create or replace function public.nestly_is_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (public.nestly_my_membership(p_family_id)).id is not null
$$;

create or replace function public.nestly_is_owner(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((public.nestly_my_membership(p_family_id)).role = 'owner', false)
$$;

create or replace function public.nestly_access(p_family_id uuid, p_key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select * from public.nestly_my_membership(p_family_id))
  select case
    when (select id from me) is null then 'none'
    when (select role from me) = 'owner' then 'edit'
    when public.nestly_key_module(p_key) = 'permissions' then 'view'
    else coalesce((select permissions ->> public.nestly_key_module(p_key) from me), 'edit')
  end
$$;

-- Links the signed-in Google account to its invitation(s); returns families.
create or replace function public.nestly_claim_membership()
returns table (family_id uuid, family_name text, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_name text := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name'
  );
begin
  if auth.uid() is null or v_email = '' then
    return;
  end if;

  update public.family_members m
     set user_id = auth.uid(),
         display_name = coalesce(m.display_name, v_name)
   where lower(m.email) = v_email
     and (m.user_id is null or m.user_id = auth.uid());

  return query
    select f.id, f.name, m.role
      from public.family_members m
      join public.families f on f.id = m.family_id
     where m.user_id = auth.uid()
     order by m.created_at;
end;
$$;

revoke all on function public.nestly_my_membership(uuid) from public, anon;
revoke all on function public.nestly_claim_membership() from public, anon;
grant execute on function public.nestly_claim_membership() to authenticated;
grant execute on function public.nestly_is_member(uuid) to authenticated;
grant execute on function public.nestly_is_owner(uuid) to authenticated;
grant execute on function public.nestly_access(uuid, text) to authenticated;

-- families
create policy "members read their family" on public.families
  for select to authenticated using (public.nestly_is_member(id));
create policy "owner renames family" on public.families
  for update to authenticated using (public.nestly_is_owner(id)) with check (public.nestly_is_owner(id));

-- family_members
create policy "members see the family roster" on public.family_members
  for select to authenticated using (public.nestly_is_member(family_id));
create policy "owner invites" on public.family_members
  for insert to authenticated with check (public.nestly_is_owner(family_id) and role = 'member');
create policy "owner edits members" on public.family_members
  for update to authenticated using (public.nestly_is_owner(family_id))
  with check (public.nestly_is_owner(family_id));
create policy "owner removes members" on public.family_members
  for delete to authenticated using (public.nestly_is_owner(family_id) and role <> 'owner');

-- family_state
create policy "read allowed modules" on public.family_state
  for select to authenticated using (public.nestly_access(family_id, key) in ('view', 'edit'));
create policy "insert editable modules" on public.family_state
  for insert to authenticated with check (public.nestly_access(family_id, key) = 'edit');
create policy "update editable modules" on public.family_state
  for update to authenticated using (public.nestly_access(family_id, key) = 'edit')
  with check (public.nestly_access(family_id, key) = 'edit');
create policy "delete editable modules" on public.family_state
  for delete to authenticated using (public.nestly_access(family_id, key) = 'edit');

create or replace function public.nestly_touch_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger family_state_touch
  before insert or update on public.family_state
  for each row execute function public.nestly_touch_state();

alter publication supabase_realtime add table public.family_state;
alter publication supabase_realtime add table public.family_members;
