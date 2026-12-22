-- More than one phone in an apartment, each marked whose it is and shown to neighbours only if that one was agreed.

-- The further numbers, holding nothing but what belongs there. null: something is wrong with them.
create function nestly_private.vaad_phones(p jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare item jsonb; out jsonb := '[]';
begin
  if p is null or p = 'null' then return out; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 3 then return null; end if;
  for item in select jsonb_array_elements(p) loop
    if jsonb_typeof(item) <> 'object' or coalesce(item->>'phone', '') !~ '^[0-9+() -]{1,25}$' or coalesce(item->>'of', 'home') not in ('husband','wife','home') then return null; end if;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('phone', item->'phone', 'of', item->'of', 'listed', coalesce(item->>'listed', '') = 'true')));
  end loop;
  return out;
end $$;

-- Those the neighbours may see; null when there are none.
create function nestly_private.vaad_listed(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(x) from jsonb_array_elements(nestly_private.vaad_phones(p)) x where x->>'listed' = 'true'
$$;

revoke all on function nestly_private.vaad_phones(jsonb), nestly_private.vaad_listed(jsonb) from public, anon, authenticated;

alter table public.vaad_records add constraint vaad_records_phones check (kind <> 'account' or nestly_private.vaad_phones(data->'phones') is not null);

create or replace function nestly_private.vaad_neighbour_change(p_id uuid, p_account text, p_num text, p_kind text, p_record text, p_data jsonb, p_deleted boolean)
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
    -- Their own phones, and which of them the neighbours see. Nothing else.
    if coalesce(p_data->>'phone', '') ~ '^[0-9+() -]{0,25}$' and coalesce(p_data->>'phoneOf', 'home') in ('husband','wife','home')
       and nestly_private.vaad_phones(p_data->'phones') is not null then
      return (old.data - 'phone' - 'phoneOf' - 'phones' - 'listed') || jsonb_strip_nulls(jsonb_build_object('phone', nullif(p_data->>'phone', ''), 'phoneOf', p_data->'phoneOf',
        'phones', nullif(nestly_private.vaad_phones(p_data->'phones'), '[]'), 'listed', coalesce(p_data->>'phone', '') <> '' and p_data->>'listed' = 'true'));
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

create or replace function public.vaad_open(p_token text, p_version text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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
                  then jsonb_strip_nulls(jsonb_build_object('unit', id, 'num', data->'num', 'name', data->'name', 'committee', data->'committee')
                    || case when data->>'listed' = 'true' then jsonb_build_object('phone', data->'phone', 'phoneOf', data->'phoneOf', 'listed', true) else '{}' end
                    || jsonb_build_object('phones', nestly_private.vaad_listed(data->'phones')))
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
       or (kind = 'account' and ((data->>'listed' = 'true' and coalesce(data->>'phone', '') <> '') or nestly_private.vaad_listed(data->'phones') is not null) and coalesce(data->>'end', '') = ''))));
  return jsonb_build_object('role', who.role, 'me', who.account, 'version', v_version, 'records', v_records, 'summary', nestly_private.vaad_summary(b.id),
    -- Not the opening sum: it belongs to the fund, which may be closed.
    'building', jsonb_build_object('id', b.id, 'name', b.name, 'data', case when v_open then b.data - 'opening' else jsonb_build_object('share', v_share, 'start', b.data->'start') end));
end $$;
