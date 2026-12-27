// A trip that misses things: expenses and receipts recorded outside it are found and joined after a confirmation, the second
// passenger's ticket gets its own expense, and "+" / a scan during a trip join it. With LOST=1 (normal build, E2EE_PW): photos without a receipt.
const { chromium, devices } = require('playwright'); const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const K = (k) => 'nestly:preview:' + k, FIN = K('beit-cohen-shor-finance-transactions'), TRIPS = K('beit-cohen-shor-finance-trips'), REC = K('nestly-receipts');
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); let fails = 0; const errs = [];
const check = (ok, l, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${l}${ok ? '' : ' — ' + x}`); };
const quiet = () => { localStorage.setItem('nestly-start-dismissed', '1'); for (const s of ['home','money','finance','trips','shopping','tasks']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); };
async function trip(b, scheme) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme }); await ctx.addInitScript(quiet);
  await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3, PLN: 0.8 }, date: day(0), sources: ['בנק ישראל'] }) }));
  let total = 21.5; await ctx.route('**/functions/v1/scan-receipt', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'PIEKARNIA', date: day(0), total, currency: 'PLN', category: 'אחר', items: [] } }) }));
  const e = (id, title, amount, rest = {}) => ({ id, title, amount, category: 'אחר', type: 'expense', status: 'done', source: 'manual', date: day(0), ...rest });
  const doc = (id, name) => ({ id, kind: 'flight', title: 'טיסה', files: [], flights: [], addedAt: day(-5), passengers: [name], expenseId: 'air' });
  const seed = { [TRIPS]: [{ id: 't1', name: 'קרקוב', currency: 'PLN', createdAt: day(-9), startDate: day(-2), endDate: day(1), docs: [doc('d1', 'ISRAELI/DAN MR'), doc('d2', 'ISRAELI/RON MR')] }],
    [FIN]: [e('fuel', 'דלק', 156, { foreign: { currency: 'PLN', amount: 195, rate: 0.8 } }), e('cable', 'Koleje Linowe', 88, { source: 'receipt_scan', date: day(-1) }), e('fuel2', 'דלק ידני', 88, { date: day(-1) }), e('home', 'חשמל', 300, { source: 'statement', date: day(-1) }), e('old', 'לפני', 50, { date: day(-20) }), e('air', 'טיסה', 1200, { foreign: { currency: 'USD', amount: 400, rate: 3 }, tripId: 't1', tripCategory: 'טיסות', date: day(-5) })],
    [REC]: [{ id: 'r1', merchant: 'Koleje Linowe', date: day(-1), total: 110, currency: 'PLN', items: [], scannedAt: day(-1), expenseId: 'cable' }, { id: 'r2', merchant: 'EXAMPLE AIR', date: day(-5), total: 400, currency: 'USD', items: [], scannedAt: day(-5), expenseId: 'gone' }] };
  await ctx.addInitScript((seed) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
  const p = await ctx.newPage(); p.on('pageerror', (x) => errs.push(x.message));
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), k), ok = (c, l, x) => check(c, scheme + ': ' + l, x);
  const a11y = async (l) => { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe }); const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].target.join(' '))); ok(!v.length, 'axe ' + l, v.join(' | ')); };
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
  const docs = p.locator('section[aria-labelledby=trip-docs-title]');
  ok(await p.isVisible('text=4 הוצאות מתאריכי הטיול לא משויכות'), 'points at what was recorded outside the trip'); ok(!(await docs.innerText()).includes('Koleje'), 'its receipt is missing before');
  await a11y('trip'); await p.screenshot({ path: `e2e/out/trip-check-${scheme}.png` });
  await p.click('.t-ticket .s-primary'); await p.waitForTimeout(300); const air = (await get(FIN)).filter((t) => t.foreign?.currency === 'USD');
  ok(air.length === 2 && air.every((t) => t.foreign.amount === 400 && t.tripId === 't1') && await p.locator('.t-ticket').count() === 0, 'second ticket: its own expense, once');
  await p.click('.t-doubles'); await a11y('choose'); await p.screenshot({ path: `e2e/out/trip-check-choose-${scheme}.png` });
  ok(await p.locator('.s-import-row input:checked').count() === 2, 'ticked: not the bank statement, not one that was scanned too') ; ok(await p.isVisible('text=כנראה כבר רשומה: Koleje Linowe'), 'says which is recorded twice');
  await p.locator('.s-import-row', { hasText: 'EXAMPLE AIR' }).locator('input').check(); await p.click('button:has-text("שיוך לטיול")'); await p.waitForTimeout(400);
  const f = await get(FIN); ok(f.filter((t) => t.tripId === 't1').length === 4 && !f.find((t) => t.id === 'home').tripId && f.length === 7, 'joined, nothing duplicated');
  ok((await docs.innerText()).includes('Koleje') && (await docs.innerText()).includes('EXAMPLE AIR') && await p.locator('.t-doubles').count() === 0, 'receipts now in the trip; not asked again');
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.click('.s-big-out'); ok(await p.isChecked('text=חלק מהטיול: קרקוב'), '"expense" during a trip is part of it'); await a11y('expense');
  await p.fill('#quick-amount', '10'); await p.fill('#quick-money-title', 'קפה'); await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  const c = (await get(FIN)).find((t) => t.title === 'קפה'); ok(c.tripId === 't1' && c.tripCategory === 'אוכל', 'saved in the trip as food', JSON.stringify(c));
  await p.click('.s-big-out'); await p.uncheck('text=חלק מהטיול: קרקוב'); await p.fill('#quick-amount', '11'); await p.fill('#quick-money-title', 'ביתי'); await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300); ok(!(await get(FIN)).find((t) => t.title === 'ביתי').tripId, 'switched off: stays outside');
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600); await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה'); ok(await p.isChecked('text=חלק מהטיול: קרקוב'), 'scan during a trip is part of it');
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes'); const s = (await get(FIN)).find((t) => t.title === 'PIEKARNIA'), r = (await get(REC))[0];
  ok(s?.tripId === 't1' && s.foreign?.currency === 'PLN' && r.tripId === 't1', 'scan saved in the trip, in zlotys', JSON.stringify([s, r]));
  // Seen from money: the receipt opens in its trip, and it is not in the general list.
  await p.click('text=לראות את הקבלה'); await p.waitForURL('**/trips?id=t1**'); ok(await p.locator('.s-sheet', { hasText: 'PIEKARNIA' }).waitFor({ timeout: 8000 }).then(() => true, () => false), 'from money, the receipt opens in its trip');
  // A trip with its own account, scanned inside it.
  total = 47.3;
  await p.evaluate((k) => { const t = JSON.parse(localStorage.getItem(k)); t[0].apart = true; localStorage.setItem(k, JSON.stringify(t)); }, TRIPS); await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600); await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה'); ok(await p.isVisible('text=לשמור כהוצאה בטיול'), 'the review says trip, not money');
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  const own = (await get(FIN)).filter((t) => t.outsideMonth), r2 = (await get(REC))[0]; ok(own.length === 1 && r2.tripId === 't1' && r2.expenseId === own[0].id, 'scanned in the trip: kept in its own account', JSON.stringify([own, r2]));
  await p.click('text=לראות את הקבלה'); await p.waitForTimeout(900); ok(await p.locator('.s-sheet', { hasText: 'PIEKARNIA' }).isVisible() && p.url().includes('id=t1'), 'and opens in place'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok((await docs.innerText()).split('PIEKARNIA').length === 3, 'both scans are in the trip receipts');
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); const all = p.locator('text=/^לכל התנועות/'); if (await all.count()) await all.click();
  ok(!(await p.locator('#receipts').innerText()).includes('PIEKARNIA') && (await p.locator('#transactions').innerText()).split('PIEKARNIA').length === 2, 'general money: no trip receipts, and nothing of the separate account'); await a11y('money');
  // Written by hand in zlotys, then scanned: recognised, attached, and counted once.
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' }); await p.screenshot({ path: `e2e/out/trip-signs-${scheme}.png`, fullPage: true }); total = 195; const before = (await get(FIN)).length;
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600); await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  ok(await p.isVisible('text=נראה שההוצאה הזו כבר רשומה'), 'a hand-written expense in zlotys is recognised'); await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  ok((await get(FIN)).length === before && (await get(REC))[0].expenseId === 'fuel', 'the receipt is attached to it, not counted twice');
}
async function lost(b) {
  const SB = 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co', KEY = 'sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1', id = 'e2e-lost-' + Date.now();
  const ctx = await b.newContext({ ...devices['iPhone 14'] }); await ctx.addInitScript(quiet); const p = await ctx.newPage(); p.on('pageerror', (x) => errs.push(x.message)); p.on('dialog', (d) => d.accept());
  const s = await (await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'e2ee-test-c@nestly.test', password: process.env.E2EE_PW }) })).json();
  const H = { apikey: KEY, Authorization: 'Bearer ' + s.access_token }, fam = (await (await fetch(SB + '/rest/v1/family_members?select=family_id&user_id=eq.' + s.user.id, { headers: H })).json())[0].family_id;
  const jpg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
  for (const n of ['a', 'b']) { const r = await fetch(`${SB}/storage/v1/object/receipt-photos/${fam}/${id}${n}-1.jpg`, { method: 'POST', headers: { ...H, 'Content-Type': 'image/jpeg' }, body: jpg }); if (!r.ok) console.log('upload', r.status); }
  await ctx.route('**/storage/v1/object/list/receipt-photos', async (r) => { const a = await r.fetch(); const j = await a.json(); await r.fulfill({ response: a, json: j.map((x) => ({ ...x, created_at: '2026-12-01T10:00:00Z' })) }); });
  await p.goto('http://localhost:3100/', { waitUntil: 'domcontentloaded' }); await p.evaluate((s) => localStorage.setItem('sb-zrbfjhhvxtbjqmcpcwyx-auth-token', JSON.stringify(s)), s);
  await p.goto('http://localhost:3100/finance'); await p.click('text=חיפוש צילומים שנשמרו', { timeout: 20000 }); await p.waitForSelector('.s-sheet .s-receipt-photo', { timeout: 15000 });
  const n = await p.locator('.s-sheet section').count(); const shown = await p.waitForFunction(() => document.querySelector('.s-sheet .s-receipt-photo')?.naturalWidth > 0, null, { timeout: 10000 }).then(() => true, () => false); check(n >= 2 && shown, 'photos without a receipt are found and shown', n);
  const mine = () => p.evaluate((id) => Object.keys(localStorage).filter((k) => /family-.*nestly-receipts$/.test(k)).flatMap((k) => JSON.parse(localStorage.getItem(k))).filter((r) => r.id.startsWith(id)), id);
  for (let i = 0; i < n && !(await mine()).length; i += 1) { await p.locator('.s-sheet >> text=להחזיר לקבלות').first().click(); await p.waitForTimeout(400); }
  check((await mine())[0]?.photos?.length === 1, 'returned to the receipts with its photo'); await p.waitForTimeout(3000);
  await fetch(`${SB}/storage/v1/object/receipt-photos`, { method: 'DELETE', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: ['a', 'b'].map((x) => `${fam}/${id}${x}-1.jpg`) }) });
}
(async () => { const b = await chromium.launch(); if (process.env.LOST) await lost(b); else await Promise.all(['light', 'dark'].map((s) => trip(b, s)));
  check(!errs.length, 'no page errors', errs.join('|')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0); })();
