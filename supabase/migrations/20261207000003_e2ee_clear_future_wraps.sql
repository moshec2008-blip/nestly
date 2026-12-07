-- A key change that failed halfway leaves wraps for a key version the family never moved to.
-- The owner may remove exactly those (above the current version) before trying again; the
-- delete policy alone cannot reach other devices' wraps, which the owner is not allowed to read.
create or replace function public.e2ee_clear_future_wraps(p_family uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  removed integer;
begin
  if not nestly_private.nestly_is_owner(p_family) then
    raise exception 'only the owner' using errcode = '42501';
  end if;
  delete from public.family_key_wraps w
   using public.family_crypto c
   where c.family_id = p_family and w.family_id = p_family and w.key_version > c.key_version;
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function public.e2ee_clear_future_wraps(uuid) from public, anon;
grant execute on function public.e2ee_clear_future_wraps(uuid) to authenticated;
