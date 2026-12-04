-- Replies to feedback (admin answers, sender sees it), app activity, and an admin-only users view.
alter table public.feedback
  add column if not exists reply text check (reply is null or char_length(reply) between 1 and 4000),
  add column if not exists replied_at timestamptz,
  add column if not exists reply_seen boolean not null default false;

create or replace function public.nestly_feedback_seen()
returns void language sql security definer set search_path = '' as $$
  update public.feedback set reply_seen = true
   where user_id = auth.uid() and reply is not null and not reply_seen
$$;
revoke all on function public.nestly_feedback_seen() from public, anon;
grant execute on function public.nestly_feedback_seen() to authenticated;

create table if not exists public.app_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  visits integer not null default 1
);
alter table public.app_presence enable row level security;
revoke all on public.app_presence from anon, authenticated;

create or replace function public.nestly_touch()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.app_presence (user_id) values (auth.uid())
  on conflict (user_id) do update
    set visits = public.app_presence.visits
               + case when public.app_presence.last_seen_at < now() - interval '30 minutes' then 1 else 0 end,
        last_seen_at = now();
end;
$$;
revoke all on function public.nestly_touch() from public, anon;
grant execute on function public.nestly_touch() to authenticated;

create or replace function public.nestly_admin_users()
returns table (
  name text, email text, family text, role text,
  joined_at timestamptz, last_sign_in_at timestamptz, last_seen_at timestamptz, visits integer
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not nestly_private.is_app_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', m.display_name)::text,
           u.email::text, f.name::text, m.role::text,
           u.created_at, u.last_sign_in_at, p.last_seen_at, coalesce(p.visits, 0)
      from auth.users u
      left join lateral (
        select fm.family_id, fm.role, fm.display_name from public.family_members fm
         where fm.user_id = u.id order by fm.created_at limit 1
      ) m on true
      left join public.families f on f.id = m.family_id
      left join public.app_presence p on p.user_id = u.id
     order by coalesce(p.last_seen_at, u.last_sign_in_at, u.created_at) desc nulls last;
end;
$$;
revoke all on function public.nestly_admin_users() from public, anon;
grant execute on function public.nestly_admin_users() to authenticated;
