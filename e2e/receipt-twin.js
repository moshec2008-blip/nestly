// The same receipt scanned again is recognised (number, time, day, shop, total), and two equal purchases are kept apart.
const { chromium, devices } = require('playwright'); const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const K = (k) => 'nestly:preview:' + k, FIN = K('beit-cohen-shor-finance-transactions'), TRIPS = K('beit-cohen-shor-finance-trips'), REC = K('nestly-receipts');
const D = new Date().toISOString().slice(0, 10); let fails = 0; const errs = [];
(async () => { const b = await chromium.launch(); await Promise.all(['light', 'dark'].map(async (scheme) => {
  const check = (ok, l, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${scheme}: ${l}${ok ? '' : ' — ' + x}`); };
  const ctx = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme }); let read = {};
  await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { PLN: 0.8 }, date: D, sources: ['בנק ישראל'] }) }));
  await ctx.route('**/functions/v1/scan-receipt', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'Kolej Example S.A.', date: D, total: 110, currency: 'PLN', category: 'אחר', items: [], receiptNumber: '', time: '', ...read } }) }));
  const e = (id, title, amount, foreign) => ({ id, title, amount, foreign, category: 'אחר', type: 'expense', status: 'done', source: 'receipt_scan', date: D });
  const seed = { [TRIPS]: [{ id: 't1', name: 'קרקוב', currency: 'PLN', createdAt: D, apart: true }], [FIN]: [e('old', 'Kolej Example', 88, { currency: 'PLN', amount: 110, rate: 0.8 })],
    [REC]: [{ id: 'r-old', merchant: 'Kolej Example', date: D, total: 110, currency: 'PLN', items: [], scannedAt: D + 'T08:00:00Z', expenseId: 'old' }] };
  await ctx.addInitScript((seed) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); localStorage.setItem('nestly-start-dismissed', '1');
    for (const s of ['home','money','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
  const p = await ctx.newPage(); p.on('pageerror', (x) => errs.push(x.message)); const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);
  const scan = async (answer) => { read = answer; await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(500); await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=שום דבר לא נשמר עד שתאשרו'); };
  const close = async () => { await p.click('.s-sheet >> text="סגירה"'); await p.waitForTimeout(500); };
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
  // 1. The old one has no number: the family is asked, and has to answer.
  await scan({ receiptNumber: 'W 0123/27', time: '10:15' });
  check(await p.isVisible('text=ייתכן שהקבלה הזו כבר צולמה') && await p.isDisabled('text=קודם בחרו'), 'not sure: asks and waits for an answer');
  if (axe) { await p.waitForTimeout(300); await p.addScriptTag({ content: axe }); const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].target.join(' '))); check(!v.length, 'axe', v.join(' | ')); }
  await p.screenshot({ path: `e2e/out/receipt-twin-${scheme}.png` });
  await p.click('text=זו אותה קבלה'); await p.click('text=אישור — בלי לרשום שוב'); await p.waitForSelector('text=זו קבלה שכבר צולמה, והיא עודכנה'); await close();
  let f = await get(FIN), r = await get(REC);
  check(f.length === 1 && r.length === 1 && r[0].id === 'r-old' && r[0].number === 'W 0123/27' && r[0].time === '10:15' && r[0].photos?.length === 1 && f[0].tripId === 't1' && f[0].outsideMonth, 'same: completed and joined to the trip, nothing added', JSON.stringify([f, r]));
  // 2. Scanned a third time: now the number is known.
  await scan({ receiptNumber: 'W0123/27', time: '10:15', merchant: 'KOLEJ EXAMPLE' });
  check(await p.isVisible('text="הקבלה הזו כבר צולמה"') && await p.isEnabled('text=אישור — בלי לרשום שוב'), 'the same number: said plainly'); await p.click('text=אישור — בלי לרשום שוב'); await p.waitForSelector('.s-outcomes'); await close();
  check((await get(FIN)).length === 1 && (await get(REC)).length === 1, 'still one receipt and one expense');
  // 3. Another ticket: same price, same day, its own number.
  await scan({ receiptNumber: 'W 0124/27', time: '10:16' });
  check(await p.locator('#scan-twin-title').count() === 0 && !await p.isVisible('text=כבר רשומה'), 'another number: another receipt, no question'); await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes'); await close();
  f = await get(FIN); r = await get(REC); check(f.length === 2 && r.length === 2 && f.every((t) => t.tripId === 't1') && r[0].number === 'W 0124/27', 'saved as a second one', JSON.stringify(r));
  await p.locator('section[aria-labelledby=trip-docs-title] .s-row-button').first().click(); check(await p.isVisible('text=מספר קבלה'), 'the number is shown on the receipt');
})); if (errs.length) { fails++; console.log('FAIL page errors', errs.join('|')); } await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0); })();
