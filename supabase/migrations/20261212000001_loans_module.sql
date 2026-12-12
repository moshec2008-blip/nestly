-- The private loans ledger (/loans) lives under the "wealth" permission:
-- hidden from members by default, like balances and debts. Only maps the new
-- key; every other key keeps its module.
create or replace function nestly_private.nestly_key_module(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when k in ('nestly-wealth', 'nestly-loans') then 'wealth'
    when k like 'beit-cohen-shor-finance%' or k in ('beit-cohen-shor-receipt-documents', 'nestly-receipts') then 'finance'
    when k = 'beit-cohen-shor-family-tasks' then 'tasks'
    when k in ('beit-cohen-shor-shopping-items', 'nestly-shopping-regulars') then 'shopping'
    when k = 'beit-cohen-shor-health-records' then 'health'
    when k = 'beit-cohen-shor-documents' then 'documents'
    when k = 'beit-cohen-shor-vehicle-records' or k like 'nestly-vehicle-%' then 'vehicles'
    when k in ('beit-cohen-shor-family-records', 'nestly-family-tree', 'beit-cohen-shor-birthdays') then 'family'
    when k = 'beit-cohen-shor-permissions' then 'permissions'
    else 'general'
  end
  from (select regexp_replace(p_key, '@enc$', '') as k) s
$$;
