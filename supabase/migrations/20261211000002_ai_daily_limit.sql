-- A daily limit on automatic reading (receipt scans and statement imports)
-- for each family, so one account cannot use up the shared Gemini quota or
-- run up a bill. Counted per Israeli calendar day. The edge functions call
-- nestly_ai_take() before they call Gemini.
create table if not exists public.ai_usage (
  family_id uuid not null references public.families (id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (family_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.nestly_ai_take()
 returns table(ok boolean, used_today integer, day_limit integer)
 language plpgsql
 security definer
 set search_path to ''
as $function$
#variable_conflict use_column
declare
  v_limit constant integer := 30;
  v_day date := (now() at time zone 'Asia/Jerusalem')::date;
  v_family uuid;
  v_used integer;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  -- The same family the app opens: a shared family before a solo one.
  select m.family_id
    into v_family
    from public.family_members m
   where m.user_id = auth.uid()
   order by (select count(*) from public.family_members o where o.family_id = m.family_id) = 1,
            m.created_at
   limit 1;
  if v_family is null then
    raise exception 'not in a family' using errcode = '42501';
  end if;

  insert into public.ai_usage as u (family_id, day, used)
  values (v_family, v_day, 1)
  on conflict (family_id, day) do update
     set used = u.used + 1
   where u.used < v_limit
  returning u.used into v_used;

  if v_used is null then
    return query select false, v_limit, v_limit;
  else
    return query select true, v_used, v_limit;
  end if;
end;
$function$;

revoke all on function public.nestly_ai_take() from public, anon;
grant execute on function public.nestly_ai_take() to authenticated;
