-- "Reset": empties every shared area of the caller's family. Only the family's owner may do it.
create or replace function public.nestly_reset_family(p_family uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not exists (
    select 1 from public.family_members m
    where m.family_id = p_family and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'only the family owner can reset' using errcode = '42501';
  end if;

  update public.family_state s
     set value = case jsonb_typeof(s.value) when 'array' then '[]'::jsonb else '{}'::jsonb end,
         updated_at = now(),
         updated_by = auth.uid()
   where s.family_id = p_family
     and jsonb_typeof(s.value) in ('array', 'object');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.nestly_reset_family(uuid) from public, anon;
grant execute on function public.nestly_reset_family(uuid) to authenticated;
