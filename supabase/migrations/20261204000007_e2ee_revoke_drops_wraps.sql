-- Revoking a device deletes every key wrap made for it, in the same transaction.
create or replace function nestly_private.e2ee_device_revoked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'revoked' and old.status <> 'revoked' then
    delete from public.family_key_wraps
     where family_id = new.family_id and slot = 'device:' || new.id::text;
  end if;
  return new;
end $$;
drop trigger if exists e2ee_device_revoked on public.family_devices;
create trigger e2ee_device_revoked after update on public.family_devices
  for each row execute function nestly_private.e2ee_device_revoked();
delete from public.family_key_wraps w using public.family_devices d
 where w.slot = 'device:' || d.id::text and d.status = 'revoked';
