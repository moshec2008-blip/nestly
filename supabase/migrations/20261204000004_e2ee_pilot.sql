-- End-to-end encryption (pilot). The server stores only public keys, wrapped (encrypted)
-- family keys and ciphertext. Nothing here can decrypt: the keys live on the family's devices.

-- Families allowed to turn it on (added by the app admin, by hand).
create table if not exists public.e2ee_pilot (
  family_id uuid primary key references public.families(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.e2ee_pilot enable row level security;
create policy "members see their pilot flag" on public.e2ee_pilot
  for select using (nestly_private.nestly_is_member(family_id));

-- Devices: public key only. The private key never leaves the device.
create table if not exists public.family_devices (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default '',
  public_key jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  created_at timestamptz not null default now(),
  approved_by uuid,
  approved_at timestamptz,
  revoked_at timestamptz
);
alter table public.family_devices enable row level security;
create policy "members see family devices" on public.family_devices
  for select using (nestly_private.nestly_is_member(family_id));
create policy "members add their own device" on public.family_devices
  for insert with check (nestly_private.nestly_is_member(family_id) and user_id = auth.uid() and status = 'pending');
create policy "members approve, owner or self revoke" on public.family_devices
  for update using (nestly_private.nestly_is_member(family_id))
  with check (nestly_private.nestly_is_member(family_id));

create or replace function nestly_private.e2ee_device_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id or new.public_key <> old.public_key then
    raise exception 'device identity is fixed' using errcode = '42501';
  end if;
  if old.status = 'revoked' and new.status <> 'revoked' then
    raise exception 'a revoked device stays revoked' using errcode = '42501';
  end if;
  if new.status = 'revoked' and old.status <> 'revoked'
     and not (nestly_private.nestly_is_owner(new.family_id) or new.user_id = auth.uid()) then
    raise exception 'only the owner (or the device user) can revoke' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists e2ee_device_guard on public.family_devices;
create trigger e2ee_device_guard before update on public.family_devices
  for each row execute function nestly_private.e2ee_device_guard();

-- The family's encryption state. `vault` is ciphertext (all key versions + the recovery
-- public key, under the newest family key); only a device holding that key can open it.
create table if not exists public.family_crypto (
  family_id uuid primary key references public.families(id) on delete cascade,
  key_version int not null default 1,
  vault jsonb not null,
  encrypted_keys text[] not null default array['beit-cohen-shor-finance-transactions', 'nestly-receipts'],
  phase text not null default 'copying' check (phase in ('copying', 'done')),
  setup_device uuid,
  verified_device uuid,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Readable copies are removed only after another device proved it can open the encrypted ones.
  constraint e2ee_verified_before_done check (phase = 'copying' or (verified_at is not null and verified_device is distinct from setup_device))
);
alter table public.family_crypto enable row level security;
create policy "members read family crypto" on public.family_crypto
  for select using (nestly_private.nestly_is_member(family_id));
create policy "owner starts encryption in a pilot family" on public.family_crypto
  for insert with check (
    nestly_private.nestly_is_owner(family_id)
    and exists (select 1 from public.e2ee_pilot p where p.family_id = family_crypto.family_id)
  );
create policy "members update family crypto" on public.family_crypto
  for update using (nestly_private.nestly_is_member(family_id))
  with check (nestly_private.nestly_is_member(family_id));

create or replace function nestly_private.e2ee_crypto_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  -- Key rotation, the vault, and switching to encrypted-only are the owner's.
  if (new.key_version <> old.key_version or new.vault <> old.vault or new.phase <> old.phase
      or new.encrypted_keys <> old.encrypted_keys)
     and not nestly_private.nestly_is_owner(new.family_id) then
    raise exception 'only the owner changes keys or the phase' using errcode = '42501';
  end if;
  if old.phase = 'done' and new.phase <> 'done' then
    raise exception 'encryption cannot be switched back here' using errcode = '42501';
  end if;
  if new.key_version < old.key_version then
    raise exception 'key version only goes up' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists e2ee_crypto_guard on public.family_crypto;
create trigger e2ee_crypto_guard before update on public.family_crypto
  for each row execute function nestly_private.e2ee_crypto_guard();

-- Wrapped family keys: one per device (slot 'device:<id>') or for the recovery code ('recovery').
create table if not exists public.family_key_wraps (
  family_id uuid not null references public.families(id) on delete cascade,
  slot text not null check (slot = 'recovery' or slot ~ '^device:[0-9a-f-]{36}$'),
  key_version int not null,
  wrapped jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (family_id, slot, key_version)
);
alter table public.family_key_wraps enable row level security;
-- A device reads only its own wraps (and the recovery one, useless without the code).
create policy "read own device wraps and recovery" on public.family_key_wraps
  for select using (
    nestly_private.nestly_is_member(family_id) and (
      slot = 'recovery' or exists (
        select 1 from public.family_devices d
        where 'device:' || d.id::text = family_key_wraps.slot and d.user_id = auth.uid() and d.status <> 'revoked'
      )
    )
  );
create policy "members wrap for family devices" on public.family_key_wraps
  for insert with check (
    nestly_private.nestly_is_member(family_id) and (
      (slot = 'recovery' and nestly_private.nestly_is_owner(family_id)) or exists (
        select 1 from public.family_devices d
        where 'device:' || d.id::text = family_key_wraps.slot and d.family_id = family_key_wraps.family_id and d.status <> 'revoked'
      )
    )
  );
create policy "owner removes wraps" on public.family_key_wraps
  for delete using (nestly_private.nestly_is_owner(family_id));

-- The encrypted copies written during the move ('<key>@enc') belong to the same module.
create or replace function nestly_private.nestly_key_module(p_key text)
 returns text language sql immutable set search_path to '' as $function$
  select case
    when k = 'nestly-wealth' then 'wealth'
    when k like 'beit-cohen-shor-finance%' or k in ('beit-cohen-shor-receipt-documents', 'nestly-receipts') then 'finance'
    when k = 'beit-cohen-shor-family-tasks' then 'tasks'
    when k in ('beit-cohen-shor-shopping-items', 'nestly-shopping-regulars') then 'shopping'
    when k = 'beit-cohen-shor-health-records' then 'health'
    when k = 'beit-cohen-shor-documents' then 'documents'
    when k = 'beit-cohen-shor-vehicle-records' or k like 'nestly-vehicle-%' then 'vehicles'
    when k in ('beit-cohen-shor-family-records', 'nestly-family-tree', 'beit-cohen-shor-birthdays') then 'family'
    when k = 'beit-cohen-shor-permissions' then 'permissions'
    else 'general'
  end
  from (select regexp_replace(p_key, '@enc$', '') as k) s
$function$;

-- Once a family is encrypted-only, the server refuses readable content for those keys
-- (an old open tab, or a bug, cannot write plain text back).
create or replace function nestly_private.e2ee_state_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.family_crypto c
    where c.family_id = new.family_id and c.phase = 'done'
      and regexp_replace(new.key, '@enc$', '') = any (c.encrypted_keys)
  ) and not (jsonb_typeof(new.value) = 'object' and new.value ? 'nestly_enc') then
    raise exception 'this family data is end-to-end encrypted: plain content refused' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists e2ee_state_guard on public.family_state;
create trigger e2ee_state_guard before insert or update on public.family_state
  for each row execute function nestly_private.e2ee_state_guard();

-- Photos of an encrypted-only family must be encrypted files ('.enc').
create or replace function nestly_private.e2ee_photo_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name like '%.enc' or not exists (
    select 1 from public.family_crypto c
    where split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
      and c.family_id = split_part(p_name, '/', 1)::uuid and c.phase = 'done'
  )
$$;
drop policy if exists "receipt photos insert" on storage.objects;
create policy "receipt photos insert" on storage.objects for insert with check (
  bucket_id = 'receipt-photos' and nestly_private.receipt_photo_access(name) = 'edit' and nestly_private.e2ee_photo_ok(name)
);

-- Reset: encrypted rows are deleted (writing an empty plain value would be refused).
create or replace function public.nestly_reset_family(p_family uuid)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  v_count integer;
  v_more integer;
  v_keys text[];
begin
  if not exists (
    select 1 from public.family_members m
    where m.family_id = p_family and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'only the family owner can reset' using errcode = '42501';
  end if;

  select encrypted_keys into v_keys from public.family_crypto where family_id = p_family;
  v_keys := coalesce(v_keys, array[]::text[]);

  delete from public.family_state s
   where s.family_id = p_family and regexp_replace(s.key, '@enc$', '') = any (v_keys);
  get diagnostics v_more = row_count;

  update public.family_state s
     set value = case jsonb_typeof(s.value) when 'array' then '[]'::jsonb else '{}'::jsonb end,
         updated_at = now(),
         updated_by = auth.uid()
   where s.family_id = p_family
     and jsonb_typeof(s.value) in ('array', 'object');
  get diagnostics v_count = row_count;
  return v_count + v_more;
end;
$function$;

grant select on public.e2ee_pilot to authenticated;
grant select, insert, update on public.family_devices to authenticated;
grant select, insert, update on public.family_crypto to authenticated;
grant select, insert, delete on public.family_key_wraps to authenticated;
