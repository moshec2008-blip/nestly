-- ה־216, for real: books that are kept, opened by a personal link per resident. No accounts, no passwords.
-- The tables are closed to everybody. The functions at the end are the only way in: each one finds out from
-- the link who is asking, and what they may see and change is decided here, not in the browser.
create table public.vaad_buildings (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  data jsonb not null default '{}',
  -- Goes up with every change, so an open page can ask cheaply whether anything is new.
  version bigint not null default 1,
  created_at timestamptz not null default now()
);

create table public.vaad_records (
  building_id uuid not null references public.vaad_buildings(id) on delete cascade,
  kind text not null check (kind in ('account','payment','expense','project','project_payment','fault','fault_note','update','message','claim')),
  id text not null check (char_length(id) between 1 and 100),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (building_id, kind, id)
);

-- One live link per resident. Only the code's hash is kept, so a link can be replaced but never read back.
create table public.vaad_links (
  token_hash text primary key check (char_length(token_hash) = 64),
  building_id uuid not null references public.vaad_buildings(id) on delete cascade,
  account_id text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (building_id, account_id)
);

-- Who changed what, and what was there before.
create table public.vaad_log (
  id bigint generated always as identity primary key,
  building_id uuid not null references public.vaad_buildings(id) on delete cascade,
  account_id text not null,
  kind text not null,
  record_id text not null,
  deleted boolean not null default false,
  was jsonb,
  at timestamptz not null default now()
);
create index vaad_log_account on public.vaad_log (building_id, account_id, at);

alter table public.vaad_buildings enable row level security;
alter table public.vaad_records enable row level security;
alter table public.vaad_links enable row level security;
alter table public.vaad_log enable row level security;
revoke all on public.vaad_buildings, public.vaad_records, public.vaad_links, public.vaad_log from public, anon, authenticated;

create schema if not exists nestly_private;

create function nestly_private.vaad_hash(p_token text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

create function nestly_private.vaad_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Jerusalem')::date
$$;

-- The role comes from the resident's own record, so blocking somebody or closing their account works at once.
create function nestly_private.vaad_who(p_token text)
returns table (building uuid, account text, num text, role text) language sql stable set search_path = '' as $$
  select l.building_id, l.account_id, r.data->>'num',
         case when r.data->>'committee' = 'true' then 'committee' when r.data->>'access' = 'true' then 'neighbour' else 'blocked' end
    from public.vaad_links l
    join public.vaad_records r on r.building_id = l.building_id and r.kind = 'account' and r.id = l.account_id and not r.deleted
   where char_length(p_token) between 32 and 100
     and l.token_hash = nestly_private.vaad_hash(p_token)
     and coalesce(r.data->>'end', '') = ''
$$;

/* ---- Sums for neighbours. The same rules as src/lib/vaad/model.ts (neighbourSummary); e2e/vaad-db.sh compares them ---- */

create function nestly_private.vaad_fee(p_building jsonb, p_account jsonb, p_month text) returns numeric language sql immutable set search_path = '' as $$
  select coalesce(
    (p_account->'part'->>p_month)::numeric,
    (select (x.rate->>'amount')::numeric from jsonb_array_elements(coalesce(p_account->'fees', '[]')) with ordinality x(rate, n) where x.rate->>'from' <= p_month order by x.n desc limit 1),
    (select (x.rate->>'amount')::numeric from jsonb_array_elements(coalesce(p_building->'fees', '[]')) with ordinality x(rate, n) where x.rate->>'from' <= p_month order by x.n desc limit 1),
    (p_building->'fees'->0->>'amount')::numeric,
    0)
$$;

-- Positive = owes, up to and including this month.
create function nestly_private.vaad_balance(p_building jsonb, p_account jsonb, p_paid numeric, p_month text) returns numeric language sql immutable set search_path = '' as $$
  select round(coalesce((p_account->>'opening')::numeric, 0) - p_paid + coalesce((
    select sum(nestly_private.vaad_fee(p_building, p_account, to_char(m, 'YYYY-MM')))
      from generate_series(
        to_date(p_account->>'start', 'YYYY-MM')::timestamp,
        least(to_date(p_month, 'YYYY-MM'), to_date(nullif(p_account->>'end', ''), 'YYYY-MM'))::timestamp,
        interval '1 month') m), 0), 2)
$$;

create function nestly_private.vaad_summary(p_id uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  b jsonb; share jsonb; out jsonb := '{"overview":null,"cash":null,"projects":null}';
  v_month text; v_late text; v_opening numeric;
begin
  select data into b from public.vaad_buildings where id = p_id;
  share := '{"open":true,"overview":"totals","cash":true,"projects":true}'::jsonb || coalesce(b->'share', '{}');
  if share->>'open' <> 'true' then return out; end if;
  v_month := to_char(nestly_private.vaad_today(), 'YYYY-MM');
  v_late := case when extract(day from nestly_private.vaad_today()) > coalesce((b->>'dueDay')::int, 10) then v_month
                 else to_char(date_trunc('month', nestly_private.vaad_today()) - interval '1 month', 'YYYY-MM') end;

  if share->>'overview' <> 'none' then
    with acc as (
      select r.data, coalesce(r.data->>'end', '') = '' as current,
             coalesce((select sum((p.data->>'amount')::numeric) from public.vaad_records p
                        where p.building_id = p_id and p.kind = 'payment' and not p.deleted and p.data->>'account' = r.id), 0) as paid
        from public.vaad_records r where r.building_id = p_id and r.kind = 'account' and not r.deleted
    ), state as (
      select data, current, nestly_private.vaad_fee(b, data, v_month) as fee,
             nestly_private.vaad_balance(b, data, paid, v_late) as late, nestly_private.vaad_balance(b, data, paid, v_month) as now
        from acc
    )
    select out || jsonb_build_object('overview', jsonb_build_object(
      'apartments', count(*) filter (where current),
      'clear', count(*) filter (where current and late <= 0.5),
      'due', coalesce(round(sum(fee) filter (where current), 2), 0),
      -- Payments cover the oldest month first, so what is missing this month is the debt, up to one month's dues.
      'covered', coalesce(round(sum(fee - case when data->>'start' <= v_month then least(fee, greatest(0, now)) else 0 end) filter (where current), 2), 0),
      'debt', coalesce(round(sum(late) filter (where late > 0.5), 2), 0),
      'house', case when share->>'overview' = 'apartments' then
        coalesce(jsonb_agg(jsonb_build_object('num', data->>'num', 'state', case when late > 0.5 then 'debt' when now > 0.5 then 'open' else 'paid' end)) filter (where current), '[]') end
    )) into out from state;
  end if;

  v_opening := coalesce((b->>'opening')::numeric, 0);
  if share->>'cash' = 'true' and (v_opening <> 0 or exists (select 1 from public.vaad_records where building_id = p_id and kind = 'expense' and not deleted)) then
    with paid as (
      select (data->>'amount')::numeric as amount, data->>'date' as day from public.vaad_records where building_id = p_id and kind = 'payment' and not deleted
    ), spent as (
      select (e.data->>'amount')::numeric as amount, e.data->>'date' as day from public.vaad_records e
       where e.building_id = p_id and e.kind = 'expense' and not e.deleted
         and not exists (select 1 from public.vaad_records j where j.building_id = p_id and j.kind = 'project' and not j.deleted and j.id = e.data->>'project')
    )
    select out || jsonb_build_object('cash', jsonb_build_object(
      'left', round(v_opening + coalesce((select sum(amount) from paid), 0) - coalesce((select sum(amount) from spent), 0), 2),
      'collected', coalesce((select round(sum(amount), 2) from paid where day like v_month || '%'), 0),
      'spent', coalesce((select round(sum(amount), 2) from spent where day like v_month || '%'), 0)
    )) into out;
  end if;

  if share->>'projects' = 'true' then
    with units as (
      select distinct data->>'unit' as unit from public.vaad_records where building_id = p_id and kind = 'account' and not deleted
    ), rows as (
      select j.id, j.data, u.unit,
             coalesce(sum((p.data->>'amount')::numeric), 0) as paid, coalesce(bool_or(p.data->>'how' = 'פטור'), false) as exempt
        from public.vaad_records j cross join units u
        left join public.vaad_records p on p.building_id = p_id and p.kind = 'project_payment' and not p.deleted and p.data->>'project' = j.id and p.data->>'unit' = u.unit
       where j.building_id = p_id and j.kind = 'project' and not j.deleted
       group by j.id, j.data, u.unit
    ), sums as (
      select id, data, round(sum(paid), 2) as collected, count(*) filter (where not exempt) * (data->>'amount')::numeric as goal from rows group by id, data
    )
    select out || jsonb_build_object('projects', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', data->>'name', 'collected', collected, 'goal', goal) order by data->>'date' desc, id), '[]')) into out from sums;
  end if;
  return out;
end $$;

/* ---- What may be stored ---- */

create function nestly_private.vaad_valid(p_kind text, p_data jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare
  k text; rate jsonb;
begin
  if jsonb_typeof(p_data) is distinct from 'object' then return false; end if;
  if octet_length(p_data::text) > (case when p_kind = 'fault' then 600000 else 20000 end) then return false; end if;
  -- Sums read these back as numbers and dates: one bad value would break the page for the whole building.
  if p_kind in ('payment','expense','project','project_payment','claim') then
    if jsonb_typeof(p_data->'amount') is distinct from 'number' or abs((p_data->>'amount')::numeric) > 1000000 then return false; end if;
  end if;
  if p_kind in ('payment','expense','project','project_payment','claim','fault','fault_note','update')
     and coalesce(p_data->>'date', '') !~ '^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$' then return false; end if;
  if p_kind = 'account' then
    if coalesce(p_data->>'start', '') !~ '^20\d\d-(0[1-9]|1[0-2])$' or coalesce(p_data->>'end', '') !~ '^(20\d\d-(0[1-9]|1[0-2]))?$'
       or coalesce(p_data->>'num', '') = '' or coalesce(p_data->>'unit', '') = '' then return false; end if;
    if jsonb_typeof(coalesce(p_data->'opening', '0')) <> 'number' then return false; end if;
    if jsonb_typeof(coalesce(p_data->'part', '{}')) <> 'object' then return false; end if;
    for k in select jsonb_object_keys(coalesce(p_data->'part', '{}')) loop
      if jsonb_typeof(p_data->'part'->k) <> 'number' then return false; end if;
    end loop;
  end if;
  if p_kind = 'building' and (
    jsonb_typeof(coalesce(p_data->'opening', '0')) <> 'number' or coalesce(p_data->>'dueDay', '10') !~ '^([1-9]|1\d|2[0-8])$'
    or coalesce(p_data->>'perFloor', '4') !~ '^([1-9]|1[0-2])$' or jsonb_typeof(coalesce(p_data->'share', '{}')) <> 'object'
    or coalesce(p_data->>'start', '2000-01') !~ '^20\d\d-(0[1-9]|1[0-2])$') then return false; end if;
  if p_kind in ('account','building') and p_data ? 'fees' then
    if jsonb_typeof(p_data->'fees') <> 'array' then return false; end if;
    for rate in select jsonb_array_elements(p_data->'fees') loop
      if jsonb_typeof(rate) <> 'object' or coalesce(rate->>'from', '') !~ '^20\d\d-(0[1-9]|1[0-2])$'
         or jsonb_typeof(coalesce(rate->'amount', 'null')) not in ('number', 'null') then return false; end if;
    end loop;
  end if;
  return true;
end $$;

-- A neighbour's change, made safe: returns what to store, or raises. Everything not listed here is refused.
create function nestly_private.vaad_neighbour_change(p_id uuid, p_account text, p_num text, p_kind text, p_record text, p_data jsonb, p_deleted boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old public.vaad_records; share jsonb; faults boolean; day text := to_char(nestly_private.vaad_today(), 'YYYY-MM-DD');
begin
  select * into old from public.vaad_records where building_id = p_id and kind = p_kind and id = p_record;
  select '{"open":true,"faults":true}'::jsonb || coalesce(data->'share', '{}') into share from public.vaad_buildings where id = p_id;
  faults := share->>'open' = 'true' and share->>'faults' = 'true';

  if p_deleted then
    if p_kind = 'claim' and old.data->>'account' = p_account then return old.data; end if;

  elsif p_kind = 'account' and old.id = p_account and not old.deleted then
    -- Their own phone, and whether the neighbours see it. Nothing else.
    if coalesce(p_data->>'phone', '') ~ '^[0-9+() -]{0,25}$' then
      return (old.data - 'phone' - 'listed') || jsonb_strip_nulls(jsonb_build_object('phone', nullif(p_data->>'phone', ''), 'listed', coalesce(p_data->>'phone', '') <> '' and p_data->>'listed' = 'true'));
    end if;

  elsif p_kind = 'message' and old.id is not null then
    if old.data->>'account' = p_account and old.data->>'from' = 'committee' and not old.deleted then return old.data || '{"seen":true}'; end if;

  elsif old.id is not null then
    null; -- anything already there stays as it is

  elsif p_kind = 'message' and char_length(trim(coalesce(p_data->>'text', ''))) between 1 and 500 then
    return jsonb_build_object('account', p_account, 'from', 'resident', 'text', trim(p_data->>'text'), 'at', to_char(now() at time zone 'Asia/Jerusalem', 'YYYY-MM-DD"T"HH24:MI:SS'));

  elsif p_kind = 'claim' and jsonb_typeof(p_data->'amount') = 'number' and (p_data->>'amount')::numeric > 0 and p_data->>'date' <= day and char_length(coalesce(p_data->>'how', '')) between 1 and 40
        and not exists (select 1 from public.vaad_records where building_id = p_id and kind = 'claim' and not deleted and data->>'account' = p_account) then
    return jsonb_build_object('account', p_account, 'amount', p_data->'amount', 'date', p_data->>'date', 'how', p_data->>'how');

  elsif p_kind = 'fault' and faults and char_length(trim(coalesce(p_data->>'title', ''))) between 1 and 120
        and coalesce(p_data->>'photo', '') ~ '^(data:image/jpeg;base64,[A-Za-z0-9+/=]+)?$' then
    return jsonb_strip_nulls(jsonb_build_object('title', trim(p_data->>'title'), 'date', day, 'urgent', false, 'handler', '', 'status', 'open', 'reporter', 'דירה ' || p_num, 'photo', nullif(p_data->>'photo', '')));

  elsif p_kind = 'fault_note' and faults and char_length(trim(coalesce(p_data->>'text', ''))) between 1 and 500
        and exists (select 1 from public.vaad_records where building_id = p_id and kind = 'fault' and id = p_data->>'fault' and not deleted) then
    return jsonb_build_object('fault', p_data->>'fault', 'by', 'דירה ' || p_num, 'text', trim(p_data->>'text'), 'date', day);
  end if;
  raise exception 'vaad:denied';
end $$;

-- Makes the resident's link, instead of any earlier one. Also run by hand once, for the first committee member.
create function nestly_private.vaad_new_link(p_id uuid, p_account text) returns text language plpgsql set search_path = '' as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.vaad_links where building_id = p_id and account_id = p_account;
  insert into public.vaad_links (token_hash, building_id, account_id) values (nestly_private.vaad_hash(v_token), p_id, p_account);
  return v_token;
end $$;

revoke all on function nestly_private.vaad_hash(text), nestly_private.vaad_today(), nestly_private.vaad_who(text), nestly_private.vaad_fee(jsonb, jsonb, text),
  nestly_private.vaad_balance(jsonb, jsonb, numeric, text), nestly_private.vaad_summary(uuid), nestly_private.vaad_valid(text, jsonb),
  nestly_private.vaad_neighbour_change(uuid, text, text, text, text, jsonb, boolean), nestly_private.vaad_new_link(uuid, text) from public, anon, authenticated;

/* ---- The way in ---- */

-- Everything this link may see. null: no such link. {"same":true}: nothing new since p_version.
create function public.vaad_open(p_token text, p_version text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who record; b public.vaad_buildings; v_version text; v_records jsonb; v_share jsonb; v_open boolean;
begin
  select * into who from nestly_private.vaad_who(p_token);
  if not found then return null; end if;
  select * into b from public.vaad_buildings where id = who.building;
  update public.vaad_links set last_used_at = now()
   where token_hash = nestly_private.vaad_hash(p_token) and (last_used_at is null or last_used_at < now() - interval '10 minutes');
  if who.role = 'blocked' then
    return jsonb_build_object('role', 'blocked', 'me', who.account, 'num', who.num);
  end if;
  v_version := b.version || '/' || nestly_private.vaad_today();
  if v_version = p_version then return '{"same":true}'; end if;

  if who.role = 'committee' then
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'data', data)), '[]') into v_records
      from public.vaad_records where building_id = b.id and not deleted;
    return jsonb_build_object('role', who.role, 'me', who.account, 'version', v_version, 'building', jsonb_build_object('id', b.id, 'name', b.name, 'data', b.data), 'records', v_records,
      'links', (select coalesce(jsonb_object_agg(account_id, jsonb_build_object('used', last_used_at)), '{}') from public.vaad_links where building_id = b.id));
  end if;

  v_share := '{"open":true,"overview":"totals","cash":true,"projects":true,"faults":true}'::jsonb || coalesce(b.data->'share', '{}');
  v_open := v_share->>'open' = 'true';
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'data',
           case when kind = 'account' and id <> who.account
                  then jsonb_strip_nulls(jsonb_build_object('unit', id, 'num', data->'num', 'name', data->'name', 'phone', data->'phone', 'listed', true, 'committee', data->'committee'))
                when kind = 'fault' then data - 'reporter' - 'seen'
                when kind = 'fault_note' then data - 'seen'
                else data end)), '[]') into v_records
    from public.vaad_records
   where building_id = b.id and not deleted and (
     (kind = 'account' and id = who.account)
     or (kind = 'message' and data->>'account' = who.account)
     or (v_open and (
       (kind in ('payment','claim') and data->>'account' = who.account)
       or kind = 'update'
       or (kind in ('fault','fault_note') and v_share->>'faults' = 'true')
       or (kind = 'account' and data->>'listed' = 'true' and coalesce(data->>'phone', '') <> '' and coalesce(data->>'end', '') = ''))));
  return jsonb_build_object('role', who.role, 'me', who.account, 'version', v_version, 'records', v_records, 'summary', nestly_private.vaad_summary(b.id),
    -- Not the opening sum: it belongs to the fund, which may be closed.
    'building', jsonb_build_object('id', b.id, 'name', b.name, 'data', case when v_open then b.data - 'opening' else jsonb_build_object('share', v_share, 'start', b.data->'start') end));
end $$;

-- All the changes, or none of them. Answers with what vaad_open would.
create function public.vaad_write(p_token text, p_changes jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who record; item jsonb; v_data jsonb; v_deleted boolean; v_kind text; v_record text; v_was jsonb; v_today int; v_photos int;
begin
  select * into who from nestly_private.vaad_who(p_token);
  if not found or who.role = 'blocked' then raise exception 'vaad:denied'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then raise exception 'vaad:invalid'; end if;
  -- One writer at a time in a building. The role is read again once it is our turn.
  perform 1 from public.vaad_buildings where id = who.building for update;
  select * into who from nestly_private.vaad_who(p_token);
  if not found or who.role = 'blocked' then raise exception 'vaad:denied'; end if;

  if who.role = 'neighbour' then
    select count(*), count(*) filter (where kind = 'fault') into v_today, v_photos from public.vaad_log
     where building_id = who.building and account_id = who.account and at > now() - interval '1 day';
    if v_today + jsonb_array_length(p_changes) > 100 or v_photos > 9 then raise exception 'vaad:limit'; end if;
  end if;

  for item in select jsonb_array_elements(p_changes) loop
    v_kind := item->>'kind'; v_record := item->>'id'; v_data := item->'data'; v_deleted := coalesce(item->>'deleted', '') = 'true';
    if v_kind is null or char_length(coalesce(v_record, '')) not between 1 and 100 then raise exception 'vaad:invalid'; end if;
    if who.role = 'neighbour' then
      v_data := nestly_private.vaad_neighbour_change(who.building, who.account, who.num, v_kind, v_record, v_data, v_deleted);
    end if;
    if not nestly_private.vaad_valid(v_kind, v_data) then raise exception 'vaad:invalid'; end if;
    select data into v_was from public.vaad_records where building_id = who.building and kind = v_kind and id = v_record;
    insert into public.vaad_records (building_id, kind, id, data, deleted) values (who.building, v_kind, v_record, v_data, v_deleted)
      on conflict (building_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted, updated_at = now();
    insert into public.vaad_log (building_id, account_id, kind, record_id, deleted, was) values (who.building, who.account, v_kind, v_record, v_deleted, v_was - 'photo');
  end loop;

  -- Without a committee member nobody could open the building again.
  if not exists (select 1 from public.vaad_records where building_id = who.building and kind = 'account' and not deleted and data->>'committee' = 'true' and coalesce(data->>'end', '') = '') then
    raise exception 'vaad:last_committee';
  end if;
  update public.vaad_buildings set version = version + 1 where id = who.building;
  return public.vaad_open(p_token);
end $$;

create function public.vaad_save_building(p_token text, p_name text, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare who record; v_was jsonb;
begin
  select * into who from nestly_private.vaad_who(p_token);
  if not found or who.role <> 'committee' then raise exception 'vaad:denied'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 120 or not nestly_private.vaad_valid('building', p_data) then raise exception 'vaad:invalid'; end if;
  select data into v_was from public.vaad_buildings where id = who.building for update;
  update public.vaad_buildings set name = trim(p_name), data = p_data, version = version + 1 where id = who.building;
  insert into public.vaad_log (building_id, account_id, kind, record_id, was) values (who.building, who.account, 'building', who.building::text, v_was);
  return public.vaad_open(p_token);
end $$;

-- A new link for a resident; the earlier one stops. The code is in this answer and nowhere else.
create function public.vaad_link(p_token text, p_account text) returns text language plpgsql security definer set search_path = '' as $$
declare who record;
begin
  select * into who from nestly_private.vaad_who(p_token);
  if not found or who.role <> 'committee' then raise exception 'vaad:denied'; end if;
  if not exists (select 1 from public.vaad_records where building_id = who.building and kind = 'account' and id = p_account and not deleted and coalesce(data->>'end', '') = '') then
    raise exception 'vaad:invalid';
  end if;
  update public.vaad_buildings set version = version + 1 where id = who.building;
  insert into public.vaad_log (building_id, account_id, kind, record_id) values (who.building, who.account, 'link', p_account);
  return nestly_private.vaad_new_link(who.building, p_account);
end $$;

create function public.vaad_unlink(p_token text, p_account text) returns void language plpgsql security definer set search_path = '' as $$
declare who record;
begin
  select * into who from nestly_private.vaad_who(p_token);
  -- Not one's own: that would lock the door from the outside.
  if not found or who.role <> 'committee' or who.account = p_account then raise exception 'vaad:denied'; end if;
  delete from public.vaad_links where building_id = who.building and account_id = p_account;
  update public.vaad_buildings set version = version + 1 where id = who.building;
  insert into public.vaad_log (building_id, account_id, kind, record_id, deleted) values (who.building, who.account, 'link', p_account, true);
end $$;

revoke all on function public.vaad_open(text, text), public.vaad_write(text, jsonb), public.vaad_save_building(text, text, jsonb), public.vaad_link(text, text), public.vaad_unlink(text, text) from public;
grant execute on function public.vaad_open(text, text), public.vaad_write(text, jsonb), public.vaad_save_building(text, text, jsonb), public.vaad_link(text, text), public.vaad_unlink(text, text) to anon, authenticated;
