-- Only addresses already listed in family_members may create an account.
-- Enabled as the Auth "before user created" hook.
create or replace function public.nestly_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if v_email <> '' and exists (
    select 1 from public.family_members m where lower(m.email) = v_email
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'not_invited')
  );
end;
$$;

revoke all on function public.nestly_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.nestly_before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
grant select on public.family_members to supabase_auth_admin;
