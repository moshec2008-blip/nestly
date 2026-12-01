-- Scanned receipts archive shares the finance permission.
create or replace function nestly_private.nestly_key_module(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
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
