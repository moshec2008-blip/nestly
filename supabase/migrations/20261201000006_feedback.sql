-- Feedback ("הצעות ושיפורים"): anyone signed in can send; app admins read,
-- mark handled, and get a push notification for every new item.
create table if not exists public.app_admins (email text primary key);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create or replace function nestly_private.is_app_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;
revoke all on function nestly_private.is_app_admin() from public, anon;
grant execute on function nestly_private.is_app_admin() to authenticated;

create or replace function public.nestly_am_i_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select nestly_private.is_app_admin()
$$;
revoke all on function public.nestly_am_i_admin() from public, anon;
grant execute on function public.nestly_am_i_admin() to authenticated;

create or replace function public.nestly_admin_user_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u join public.app_admins a on lower(a.email) = lower(u.email)
$$;
revoke all on function public.nestly_admin_user_ids() from public, anon, authenticated;
grant execute on function public.nestly_admin_user_ids() to service_role;

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  family_id uuid references public.families(id) on delete set null,
  email text,
  name text,
  kind text not null default 'idea' check (kind in ('idea', 'bug', 'love')),
  message text not null check (char_length(message) between 1 and 4000),
  screen text,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
create policy "anyone signed in can send feedback" on public.feedback
  for insert to authenticated with check (user_id = auth.uid());
create policy "admins read feedback" on public.feedback
  for select to authenticated using (nestly_private.is_app_admin() or user_id = auth.uid());
create policy "admins mark feedback handled" on public.feedback
  for update to authenticated using (nestly_private.is_app_admin()) with check (nestly_private.is_app_admin());

create or replace function public.nestly_feedback_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
    body := jsonb_build_object('type', 'feedback', 'id', new.id),
    timeout_milliseconds := 20000);
  return new;
end;
$$;
revoke all on function public.nestly_feedback_notify() from public, anon, authenticated;
drop trigger if exists feedback_notify on public.feedback;
create trigger feedback_notify after insert on public.feedback
  for each row execute function public.nestly_feedback_notify();
