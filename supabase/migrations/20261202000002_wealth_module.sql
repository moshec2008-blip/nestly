-- "The full picture" (balances, loans, private debts) is the most sensitive
-- area. It has its own permission, and unlike other areas it is hidden from
-- members until the family owner grants view or edit.
create or replace function nestly_private.nestly_key_module(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_key = 'nestly-wealth' then 'wealth'
    when p_key like 'beit-cohen-shor-finance%' or p_key in ('beit-cohen-shor-receipt-documents', 'nestly-receipts') then 'finance'
    when p_key = 'beit-cohen-shor-family-tasks' then 'tasks'
    when p_key in ('beit-cohen-shor-shopping-items', 'nestly-shopping-regulars') then 'shopping'
    when p_key = 'beit-cohen-shor-health-records' then 'health'
    when p_key = 'beit-cohen-shor-documents' then 'documents'
    when p_key = 'beit-cohen-shor-vehicle-records' or p_key like 'nestly-vehicle-%' then 'vehicles'
    when p_key in ('beit-cohen-shor-family-records', 'nestly-family-tree', 'beit-cohen-shor-birthdays') then 'family'
    when p_key = 'beit-cohen-shor-permissions' then 'permissions'
    else 'general'
  end
$$;

create or replace function nestly_private.nestly_access(p_family_id uuid, p_key text)
returns text
language sql
stable security definer
set search_path = ''
as $$
  with me as (select * from nestly_private.nestly_my_membership(p_family_id))
  select case
    when (select id from me) is null then 'none'
    when (select role from me) = 'owner' then 'edit'
    when nestly_private.nestly_key_module(p_key) = 'permissions' then 'view'
    when nestly_private.nestly_key_module(p_key) = 'wealth'
      then coalesce((select permissions ->> 'wealth' from me), 'none')
    else coalesce((select permissions ->> nestly_private.nestly_key_module(p_key) from me), 'edit')
  end
$$;
