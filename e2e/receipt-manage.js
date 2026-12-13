// Receipt sheet: edit (receipt + linked expense follow), delete receipt only, delete receipt + expense, delete without link.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(([FIN, REC, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([
      {id:'e1',title:'שופרסל',category:'סופר',amount:99,type:'expense',date:today,status:'done',source:'receipt_scan'},
      {id:'e2',title:'רמי לוי',category:'סופר',amount:50,type:'expense',date:today,status:'done',source:'receipt_scan'},
      {id:'e3',title:'פז',category:'רכב',amount:250,type:'expense',date:today,status:'done'}]));
    localStorage.setItem(REC, JSON.stringify([
      {id:'r1',merchant:'שופרסל',date:today,total:99,items:[{name:'חלב',price:6.9,quantity:1}],expenseId:'e1'},
      {id:'r2',merchant:'רמי לוי',date:today,total:50,items:[{name:'לחם',price:9,quantity:1}],expenseId:'e2'},
      {id:'r3',merchant:'חנות בלי הוצאה',date:today,total:20,items:[{name:'מים',price:5,quantity:1}]}])); }, [FIN, REC, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  const fin = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), FIN);
  const rec = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), REC);
  const openRecFromExpense = async (t) => { await p.click(`.s-row-button:has-text("${t}")`); await p.waitForTimeout(300); await p.click('.s-sheet button:has-text("פתיחת הקבלה")'); await p.waitForTimeout(300); };
  // 1. edit with expense following
  await openRecFromExpense('שופרסל');
  await p.click('.s-sheet button:has-text("עריכת הקבלה")');
  await p.fill('input[aria-label="סה״כ בקבלה"]', '120,50'); // decimal comma must stay 120.5, never 12050
  await p.fill('input[aria-label="שם העסק"]', 'שופרסל דיל');
  await p.click('.s-sheet button:has-text("שמירת השינויים")'); await p.waitForTimeout(300);
  const e1 = (await fin()).find(t => t.id === 'e1'), r1 = (await rec()).find(t => t.id === 'r1');
  console.log('edit: receipt', r1.merchant, r1.total, '| expense', e1.title, e1.amount);
  console.log('sheet title shows new name:', clean(await p.locator('.s-sheet h2').first().innerText()).includes('שופרסל דיל'));
  // 2. delete receipt only
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  console.log('delete prompt:', clean(await p.locator('.s-sheet [aria-label="מחיקת הקבלה"] .s-detail').first().innerText()));
  await p.click('.s-sheet button:has-text("רק את הקבלה")'); await p.waitForTimeout(400);
  console.log('after receipt-only: receipts', (await rec()).map(r => r.id).join(','), '| expenses', (await fin()).map(t => t.id).join(','));
  // 3. delete receipt + expense
  await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(300);
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await openRecFromExpense('רמי לוי');
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  await p.click('.s-sheet button:has-text("את הקבלה ואת ההוצאה")'); await p.waitForTimeout(400);
  console.log('after both: receipts', (await rec()).map(r => r.id).join(','), '| expenses', (await fin()).map(t => t.id).join(','));
  // 4. delete receipt without expense (open from archive)
  await p.goto('http://localhost:3100/finance?receipt=r3', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  console.log('no-link prompt:', clean(await p.locator('.s-sheet [aria-label="מחיקת הקבלה"] .s-detail').first().innerText()));
  await p.click('.s-sheet button.s-danger:has-text("מחיקת הקבלה")'); await p.waitForTimeout(400);
  console.log('after no-link delete: receipts', (await rec()).length, '| expenses', (await fin()).map(t => t.id).join(','));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
