-- When someone opened Nestly on their own before being invited, they own an
-- empty private family. Once a family member invites them, the shared family
-- must be the one they land in. Nothing is deleted: the solo family is simply
-- listed after the shared one.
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
begin
  if auth.uid() is null or v_email = '' then
    return;
  end if;

  -- 1. Accept invitations sent to this address.
  update public.family_members m
     set user_id = auth.uid(),
         display_name = coalesce(m.display_name, v_name)
   where lower(m.email) = v_email
     and (m.user_id is null or m.user_id = auth.uid());

  -- 2. Nobody invited this person: give them a clean family of their own.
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
