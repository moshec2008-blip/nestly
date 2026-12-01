-- Open sign-up: anyone may register. A first sign-in accepts pending
-- invitations; if there are none, the user gets a clean family they own.
-- (The invite-only "before user created" hook was switched off in Auth.)
drop function if exists public.nestly_claim_membership();

create function public.nestly_claim_membership()
returns table (family_id uuid, family_name text, role text, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_name text := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    split_part(v_email, '@', 1)
  );
  v_family uuid;
  v_created boolean := false;
begin
  if auth.uid() is null or v_email = '' then
    return;
  end if;

  update public.family_members m
     set user_id = auth.uid(),
         display_name = coalesce(m.display_name, v_name)
   where lower(m.email) = v_email
     and (m.user_id is null or m.user_id = auth.uid());

  if not exists (select 1 from public.family_members m where m.user_id = auth.uid()) then
    insert into public.families (name)
    values ('המשפחה של ' || coalesce(nullif(split_part(v_name, ' ', 1), ''), 'שלי'))
    returning id into v_family;

    insert into public.family_members (family_id, email, user_id, display_name, role)
    values (v_family, v_email, auth.uid(), v_name, 'owner');

    v_created := true;
  end if;

  return query
    select f.id, f.name, m.role, (v_created and f.id = v_family)
      from public.family_members m
      join public.families f on f.id = m.family_id
     where m.user_id = auth.uid()
     order by m.created_at;
end;
$$;

revoke all on function public.nestly_claim_membership() from public, anon;
grant execute on function public.nestly_claim_membership() to authenticated;
