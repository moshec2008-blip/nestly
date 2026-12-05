-- Reset the TEST family only (sample data) before another run of e2e/e2ee.js (run as SQL by the admin).
delete from public.family_key_wraps where family_id = '898514ca-2db0-45fa-82ea-fec5417da124';
delete from public.family_crypto where family_id = '898514ca-2db0-45fa-82ea-fec5417da124';
delete from public.family_devices where family_id = '898514ca-2db0-45fa-82ea-fec5417da124';
delete from public.family_state where family_id = '898514ca-2db0-45fa-82ea-fec5417da124';
insert into public.family_state (family_id, key, value) values
  ('898514ca-2db0-45fa-82ea-fec5417da124', 'beit-cohen-shor-finance-transactions',
   '[{"id":"t-1","type":"expense","title":"מכולת לדוגמה","amount":111.5,"category":"סופר","date":"2026-12-01","status":"done"},{"id":"t-2","type":"expense","title":"תנועה מתדפיס לדוגמה","amount":42,"category":"אחר","date":"2026-11-28","status":"done","source":"statement"}]'),
  ('898514ca-2db0-45fa-82ea-fec5417da124', 'nestly-receipts', '[]');
