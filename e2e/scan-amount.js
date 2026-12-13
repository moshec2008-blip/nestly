// Scan review: an expense chosen with no clear positive amount cannot be saved as zero.
// Receipt-only saving (expense unchecked) still works. Real assertions.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'רמי לוי', date: today, total: 187.4, category: 'סופר', items: [{ name: 'חלב', quantity: 1, price: 7.5 }] } }) }));
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const fin = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), FIN);
  const rec = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), REC);
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  const save = p.locator('.s-sheet button:has-text("אישור ושמירה")');
  ok(!(await save.isDisabled()), 'a read amount saves');
  for (const bad of ['abc', '1.200', '0', '', '-5']) {
    await p.fill('#scan-amount', bad); await p.waitForTimeout(100);
    ok(await save.isDisabled() && await p.locator('#scan-amount-error').count() === 1, `amount "${bad}" blocks saving and shows the error`);
  }
  await p.fill('#scan-amount', '24,50'); await p.waitForTimeout(100);
  ok(!(await save.isDisabled()) && await p.locator('#scan-amount-error').count() === 0, 'amount "24,50" is accepted');
  // receipt only: expense unchecked, even with an unusable amount
  await p.fill('#scan-amount', 'abc');
  await p.uncheck('.s-sheet .s-toggle input[type=checkbox]'); await p.waitForTimeout(100);
  ok(!(await save.isDisabled()), 'receipt-only saving is allowed when the expense is unchecked');
  await save.click(); await p.waitForSelector('.s-outcomes'); await p.waitForTimeout(300);
  ok((await fin()).length === 0 && (await rec()).length === 1, 'receipt saved, no expense created');
  ok(/לא נרשמה הוצאה/.test(await p.locator('.s-outcomes').innerText()), 'the message says no expense was recorded, because it was not chosen');
  ok(errs.length === 0, 'no page errors ' + errs.join('|')); await ctx.close(); }
 await b.close(); console.log(fail ? 'FAILED ' + fail : 'ALL PASS'); process.exit(fail ? 1 : 0); })();
