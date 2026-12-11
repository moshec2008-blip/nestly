-- Invitations are matched by email address. Accept them only once that
-- address is confirmed, so nobody can sign up with someone else's invited
-- address and land in that family. Google sign-ins are confirmed by Google;
-- email/password sign-ups are confirmed by the link in the welcome email.
-- Someone who is not confirmed yet still gets their own empty family, and the
-- invitation is accepted on the first sign-in after they confirm.
create or replace function public.nestly_claim_membership()
 returns table(family_id uuid, family_name text, role text, is_new boolean)
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_name text := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    split_part(v_email, '@', 1)
  );
  v_family uuid;
  v_created boolean := false;
  v_confirmed boolean := false;
begin
  if auth.uid() is null or v_email = '' then
    return;
  end if;

  select u.email_confirmed_at is not null
    into v_confirmed
    from auth.users u
   where u.id = auth.uid()
     and lower(u.email) = v_email;

  -- 1. Accept invitations sent to this address, only if the address is confirmed.
  if coalesce(v_confirmed, false) then
    update public.family_members m
       set user_id = auth.uid(),
           display_name = coalesce(m.display_name, v_name)
     where lower(m.email) = v_email
       and (m.user_id is null or m.user_id = auth.uid());
  end if;

  -- 2. Nobody invited this person (or not confirmed yet): a clean family of their own.
  if not exists (select 1 from public.family_members m where m.user_id = auth.uid()) then
    insert into public.families (name)
    values ('המשפחה של ' || coalesce(nullif(split_part(v_name, ' ', 1), ''), 'שלי'))
    returning id into v_family;

    insert into public.family_members (family_id, email, user_id, display_name, role)
    values (v_family, v_email, auth.uid(), v_name, 'owner');

    v_created := true;
  end if;

  -- 3. Shared families first; a family with only this person in it comes last.
  return query
    select f.id, f.name, m.role, (v_created and f.id = v_family)
      from public.family_members m
      join public.families f on f.id = m.family_id
     where m.user_id = auth.uid()
     order by (select count(*) from public.family_members o where o.family_id = f.id) = 1,
              m.created_at;
end;
$function$;
