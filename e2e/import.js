const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(([FIN]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([{id:'h',title:'פז',category:'חשבונות',amount:90,type:'expense',date:'2026-11-02',status:'done'},{id:'i',title:'משכורת',category:'משכורת',amount:10000,type:'income',date:'2026-12-01',status:'done'}]));
    localStorage.setItem('nestly:preview:beit-cohen-shor-finance-setaside', JSON.stringify([{id:'maaser',kind:'maaser',percent:10,startMonth:'2026-12'}])); }, [FIN]);
  await ctx.route('**/functions/v1/import-statement', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isStatement: true, source: 'בנק', transactions: [
    { date: '2026-12-02', description: 'קופת העיר תרומה', amount: 180, direction: 'out', category: 'אחר' },
    { date: '2026-12-02', description: 'פז 4411', amount: 200, direction: 'out', category: 'רכב' },
    { date: '2026-12-02', description: 'דלק סונול', amount: 150, direction: 'out', category: 'אחר' },
    { date: '2026-12-02', description: 'חברת החשמל', amount: 400, direction: 'out', category: 'חשבונות' } ] } }) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  await p.setInputFiles('input[accept^=".xlsx"]', __dirname + '/sample-statement.csv'); console.log('consent before sending:', await p.locator('text=לשלוח לקריאה').waitFor({ timeout: 5000 }).then(() => true, () => false)); await p.click('text=לשלוח לקריאה'); await p.waitForSelector('.s-import-category');
  const cats = await p.locator('.s-import-category').evaluateAll(els => els.map(e => e.value));
  console.log('review categories:', cats.join(', '));
  await p.click('.s-sheet button:has-text("שמירת")'); await p.waitForTimeout(400);
  await p.keyboard.press('Escape'); await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  console.log('maaser row:', (await p.locator('.s-setaside .s-row').first().innerText()).replace(/\s+/g, ' '));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
