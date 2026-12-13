// Quick expense: "דלק 120" in one line works only with an empty amount box; an unclear amount
// ("1.200") blocks the button and Enter, and never takes the number from the description.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const fin = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), FIN);
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  await p.click('.s-big-out'); await p.waitForTimeout(300);
  const save = p.locator('.s-sheet button[type=submit]');
  await p.fill('#quick-amount', '1.200'); await p.fill('#quick-money-title', 'דלק 120'); await p.waitForTimeout(100);
  ok(await save.isDisabled() && await p.locator('#quick-amount-error').count() === 1, 'unclear amount + "דלק 120": blocked, with a message');
  await p.press('#quick-money-title', 'Enter'); await p.waitForTimeout(300);
  ok((await fin()).length === 0, 'Enter does not save either');
  await p.fill('#quick-amount', ''); await p.waitForTimeout(100);
  ok(!(await save.isDisabled()) && /120/.test(await save.innerText()), 'empty amount: "דלק 120" is understood');
  await save.click(); await p.waitForTimeout(400);
  const saved = await fin();
  ok(saved.length === 1 && saved[0].amount === 120 && saved[0].title === 'דלק', 'saved 120 for "דלק"');
  ok(errs.length === 0, 'no page errors ' + errs.join('|')); await ctx.close(); }
 await b.close(); console.log(fail ? 'FAILED ' + fail : 'ALL PASS'); process.exit(fail ? 1 : 0); })();
