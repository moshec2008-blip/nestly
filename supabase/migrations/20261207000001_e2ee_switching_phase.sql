-- Switching to encrypted-only becomes a phase of its own, and "done" is the server's call.
--   copying   → readable rows + an encrypted twin of each (nothing deleted yet)
--   switching → every device writes ciphertext only; the owner's device converts, then deletes
--               the readable copies (resumable: pressing again continues where it stopped)
--   done      → refused while anything readable is left, or when the device that checked the
--               encrypted copies from another device no longer holds the current key.

alter table public.family_crypto drop constraint if exists family_crypto_phase_check;
alter table public.family_crypto
  add constraint family_crypto_phase_check check (phase in ('copying', 'switching', 'done'));

create or replace function nestly_private.e2ee_crypto_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  -- Key rotation, the vault, and the phase are the owner's.
  if (new.key_version <> old.key_version or new.vault <> old.vault or new.phase <> old.phase
      or new.encrypted_keys <> old.encrypted_keys)
     and not nestly_private.nestly_is_owner(new.family_id) then
    raise exception 'only the owner changes keys or the phase' using errcode = '42501';
  end if;
  if new.key_version < old.key_version then
    raise exception 'key version only goes up' using errcode = '42501';
  end if;
  if new.phase <> old.phase then
    -- Forward only, one step at a time.
    if not ((old.phase = 'copying' and new.phase = 'switching') or (old.phase = 'switching' and new.phase = 'done')) then
      raise exception 'encryption phase moves forward one step: copying, switching, done' using errcode = '42501';
    end if;
    if new.phase = 'done' then
      if exists (
        select 1 from public.family_state s
         where s.family_id = new.family_id and s.key = any (new.encrypted_keys)
           and not (jsonb_typeof(s.value) = 'object' and s.value ? 'nestly_enc')
      ) then
        raise exception 'not done: readable data is still on the server' using errcode = '22023';
      end if;
      if exists (
        select 1 from public.family_state s
         where s.family_id = new.family_id and s.key like '%@enc'
      ) then
        raise exception 'not done: the moving copies are still on the server' using errcode = '22023';
      end if;
      if exists (
        select 1 from storage.objects o
         where o.bucket_id = 'receipt-photos'
           and split_part(o.name, '/', 1) = new.family_id::text
           and o.name not like '%.enc'
      ) then
        raise exception 'not done: readable receipt photos are still stored' using errcode = '22023';
      end if;
      if not exists (
        select 1 from public.family_devices d
          join public.family_key_wraps w
            on w.family_id = d.family_id and w.slot = 'device:' || d.id::text and w.key_version = new.key_version
         where d.id = new.verified_device and d.family_id = new.family_id and d.status = 'active'
      ) then
        raise exception 'not done: the device that checked the copies must still hold the current key' using errcode = '22023';
      end if;
    end if;
  end if;
  return new;
end $$;

-- From "switching" on, the server refuses readable content for the encrypted keys and photos.
create or replace function nestly_private.e2ee_state_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.family_crypto c
    where c.family_id = new.family_id and c.phase in ('switching', 'done')
      and regexp_replace(new.key, '@enc$', '') = any (c.encrypted_keys)
  ) and not (jsonb_typeof(new.value) = 'object' and new.value ? 'nestly_enc') then
    raise exception 'this family data is end-to-end encrypted: plain content refused' using errcode = '22023';
  end if;
  return new;
end $$;

create or replace function nestly_private.e2ee_photo_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name like '%.enc' or not exists (
    select 1 from public.family_crypto c
    where split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
      and c.family_id = split_part(p_name, '/', 1)::uuid and c.phase in ('switching', 'done')
  )
$$;
