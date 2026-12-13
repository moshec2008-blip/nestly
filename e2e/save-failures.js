// Write failures are told as they are, and a retry never duplicates:
// quick expense (form stays with what was typed), scan with the expense write failing,
// scan with the receipt write failing after the expense was saved. Real assertions.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'רמי לוי', date: today, total: 187.4, category: 'סופר', items: [{ name: 'חלב', quantity: 1, price: 7.5 }] } }) }));
  await ctx.addInitScript(() => {
    // A test switch: writes to a key ending with window.__failKey throw, like a full storage.
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (window.__failKey && String(k).endsWith(window.__failKey)) throw new Error('quota'); return original.call(this, k, v); };
    if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const fin = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), FIN);
  const rec = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), REC);
  const failOn = (key) => p.evaluate((k) => { window.__failKey = k; }, key);

  // 1. quick expense
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  await p.click('.s-big-out'); await p.waitForTimeout(300);
  await p.fill('#quick-amount', '35'); await p.fill('#quick-money-title', 'פלאפל');
  await failOn('finance-transactions');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  ok(await p.locator('.s-sheet [role=alert]').count() > 0 && await p.inputValue('#quick-amount') === '35' && await p.inputValue('#quick-money-title') === 'פלאפל', 'quick add: failure shown, form stays with what was typed');
  await failOn('');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(400);
  ok((await fin()).filter(t => t.title === 'פלאפל').length === 1, 'quick add: retry saves exactly once');

  const scan = async () => {
    await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
    await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  };
  const before = (await fin()).length;

  // 2. scan: the expense write fails → nothing saved, no receipt with a dangling link
  await scan();
  await failOn('finance-transactions');
  await p.click('.s-sheet button:has-text("אישור ושמירה")'); await p.waitForTimeout(500);
  const msg2 = await p.locator('.s-sheet [role=alert] .s-detail').innerText().catch(() => '');
  ok(/ההוצאה לא נשמרה/.test(msg2) && (await rec()).length === 0 && (await fin()).length === before, 'scan: expense failed → told so, no receipt, no expense');
  await failOn('');
  await p.click('.s-sheet button:has-text("לנסות לשמור שוב")'); await p.waitForSelector('.s-outcomes');
  ok((await fin()).length === before + 1 && (await rec()).length === 1 && (await rec())[0].expenseId === (await fin())[0].id, 'scan: retry saves one expense and one linked receipt');

  // 3. scan: expense saved, receipt write fails → accurate message, retry does not duplicate
  await scan();
  // The same purchase as before is offered as "already recorded"; this is a different one.
  await p.waitForTimeout(400);
  // The same receipt again is caught as already scanned (expense turned off); here it is a new one.
  await p.check('.s-sheet .s-toggle input[type=checkbox]'); await p.waitForTimeout(300);
  if (await p.locator('text=זו קנייה אחרת').count()) await p.click('text=זו קנייה אחרת');
  await p.waitForTimeout(200);
  await failOn('nestly-receipts');
  await p.click('.s-sheet button:has-text("אישור ושמירה")'); await p.waitForTimeout(500);
  const msg3 = await p.locator('.s-sheet [role=alert] .s-detail').innerText().catch(() => '');
  ok(/ההוצאה נשמרה, אבל הקבלה לא נשמרה/.test(msg3), 'scan: receipt failed after expense → the message says exactly that');
  await failOn('');
  await p.click('.s-sheet button:has-text("לנסות לשמור שוב")'); await p.waitForSelector('.s-outcomes');
  ok((await fin()).length === before + 2 && (await rec()).length === 2, 'scan: retry adds the receipt only, the expense is not recorded twice');
  ok(errs.length === 0, 'no page errors ' + errs.join('|')); await ctx.close(); }
 await b.close(); console.log(fail ? 'FAILED ' + fail : 'ALL PASS'); process.exit(fail ? 1 : 0); })();
