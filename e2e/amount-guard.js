// Unclear amounts never save: loan "1.200" over a 900 balance keeps 900, with a short message; "1,200" saves 1200.
// A loan form opened before a repayment does not bring back the old balance.
const { chromium, devices } = require('playwright');
const W = 'nestly:preview:nestly-wealth';
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((W) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks','wealth']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(W, JSON.stringify([{ id: 'l1', kind: 'loan', title: 'משכנתא', amount: 900, updatedAt: '2026-12-01T00:00:00Z' }])); }, W);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const loan = () => p.evaluate((W) => JSON.parse(localStorage.getItem(W)).find(i => i.id === 'l1'), W);
  await p.goto('http://localhost:3100/wealth', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  await p.click('button:has-text("משכנתא")'); await p.waitForTimeout(300);
  await p.click('.s-sheet button:text-is("עריכה")'); await p.waitForTimeout(300);
  await p.fill('#loan-amount', '1.200');
  const save = p.locator('.s-sheet .s-primary:text-is("שמירה")');
  console.log('"1.200": save disabled', await save.isDisabled(), '| message', await p.locator('.s-sheet [role=alert]').count() > 0);
  await p.press('#loan-amount', 'Enter'); await p.waitForTimeout(300);
  console.log('"1.200": stored amount', (await loan()).amount);
  // Meanwhile a repayment lowers the balance to 800 (as another screen/device would).
  await p.evaluate((W) => { const items = JSON.parse(localStorage.getItem(W)); items[0] = { ...items[0], amount: 800, payments: [{ amount: 100, date: '2026-12-10' }] }; localStorage.setItem(W, JSON.stringify(items)); }, W);
  await p.fill('#loan-amount', '900'); // the form still shows the old balance — unchanged by the user
  await p.fill('#loan-title', 'משכנתא — בנק'); await save.click(); await p.waitForTimeout(400);
  const after = await loan();
  console.log('stale form, renamed only:', after.title, '| amount', after.amount, '| payments', (after.payments || []).length);
  await p.click('button:has-text("משכנתא")'); await p.waitForTimeout(300);
  await p.click('.s-sheet button:text-is("עריכה")'); await p.waitForTimeout(300);
  await p.fill('#loan-amount', '1,200'); await save.click(); await p.waitForTimeout(400);
  console.log('"1,200": stored amount', (await loan()).amount);
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
