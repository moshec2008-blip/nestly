// Receipt sheet: edit (receipt + linked expense follow, nothing overwritten), delete receipt only,
// delete receipt + expense; deleting an expense that has a receipt (keep receipt / delete both).
// Real assertions: any FAIL exits non-zero.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(([FIN, REC, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([
      {id:'e1',title:'שופרסל',category:'סופר',amount:99,type:'expense',date:today,status:'done',source:'receipt_scan'},
      {id:'e2',title:'רמי לוי',category:'סופר',amount:50,type:'expense',date:today,status:'done',source:'receipt_scan'},
      {id:'e3',title:'פז',category:'רכב',amount:250,type:'expense',date:today,status:'done'},
      {id:'e4',title:'ויקטורי',category:'סופר',amount:80,type:'expense',date:today,status:'done',source:'receipt_scan'},
      {id:'e5',title:'טיב טעם',category:'סופר',amount:60,type:'expense',date:today,status:'done',source:'receipt_scan'}]));
    localStorage.setItem(REC, JSON.stringify([
      {id:'r1',merchant:'שופרסל',date:today,total:99,items:[{name:'חלב',price:6.9,quantity:1}],expenseId:'e1'},
      {id:'r2',merchant:'רמי לוי',date:today,total:50,items:[{name:'לחם',price:9,quantity:1}],expenseId:'e2'},
      {id:'r3',merchant:'חנות בלי הוצאה',date:today,total:20,items:[{name:'מים',price:5,quantity:1}]},
      {id:'r4',merchant:'ויקטורי',date:today,total:80,items:[{name:'גבינה',price:9,quantity:1}],expenseId:'e4'},
      {id:'r5',merchant:'טיב טעם',date:today,total:60,items:[{name:'קפה',price:9,quantity:1}],expenseId:'e5'}])); }, [FIN, REC, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  const fin = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), FIN);
  const rec = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), REC);
  const openRecFromExpense = async (t) => { await p.click(`.s-row-button:has-text("${t}")`); await p.waitForTimeout(300); await p.click('.s-sheet button:has-text("פתיחת הקבלה")'); await p.waitForTimeout(300); };

  // 1. the expense amount was changed separately: renaming the receipt must not overwrite it
  await p.evaluate(([k]) => { const l = JSON.parse(localStorage.getItem(k)); l.find(t => t.id === 'e1').amount = 105; localStorage.setItem(k, JSON.stringify(l)); }, [FIN]);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await openRecFromExpense('שופרסל');
  await p.click('.s-sheet button:has-text("עריכת הקבלה")');
  await p.fill('input[aria-label="שם העסק"]', 'שופרסל דיל');
  await p.click('.s-sheet button:has-text("שמירת השינויים")'); await p.waitForTimeout(300);
  let e1 = (await fin()).find(t => t.id === 'e1'), r1 = (await rec()).find(t => t.id === 'r1');
  ok(r1.merchant === 'שופרסל דיל' && r1.total === 99, 'name-only edit: receipt renamed, total kept');
  ok(e1.amount === 105, 'name-only edit: an amount edited separately on the expense is not overwritten (105)');
  ok(e1.title === 'שופרסל דיל', 'name-only edit: the expense name follows when it matched');

  // 2. total with a decimal comma; unclear input blocks saving
  await p.click('.s-sheet button:has-text("עריכת הקבלה")');
  await p.fill('input[aria-label="סה״כ בקבלה"]', '1.200');
  ok(await p.locator('.s-sheet button:has-text("שמירת השינויים")').isDisabled(), 'unclear total "1.200" blocks saving');
  await p.fill('input[aria-label="סה״כ בקבלה"]', '120,50');
  await p.click('.s-sheet button:has-text("שמירת השינויים")'); await p.waitForTimeout(300);
  r1 = (await rec()).find(t => t.id === 'r1'); e1 = (await fin()).find(t => t.id === 'e1');
  ok(r1.total === 120.5, 'receipt total "120,50" saved as 120.5');
  ok(e1.amount === 105, 'expense amount edited separately still not overwritten when the total changes');

  // 3. delete receipt only
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  await p.click('.s-sheet button:has-text("רק את הקבלה")'); await p.waitForTimeout(500);
  ok(!(await rec()).some(r => r.id === 'r1') && (await fin()).some(t => t.id === 'e1'), 'receipt only: receipt gone, expense stays');

  // 4. delete receipt + expense
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await openRecFromExpense('רמי לוי');
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  await p.click('.s-sheet button:has-text("את הקבלה ואת ההוצאה")'); await p.waitForTimeout(500);
  ok(!(await rec()).some(r => r.id === 'r2') && !(await fin()).some(t => t.id === 'e2'), 'receipt + expense: both gone');

  // 5. delete a receipt that has no expense
  await p.goto('http://localhost:3100/finance?receipt=r3', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.click('.s-sheet button:has-text("מחיקת הקבלה")');
  await p.click('.s-sheet button.s-danger:has-text("מחיקת הקבלה")'); await p.waitForTimeout(400);
  ok(!(await rec()).some(r => r.id === 'r3'), 'no-link receipt deleted');

  // 6. delete an expense that has a receipt — default keeps the receipt (link cleared)
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('.s-row-button:has-text("ויקטורי")'); await p.waitForTimeout(300);
  await p.click('.s-sheet button.s-danger:has-text("מחיקה")'); await p.waitForTimeout(200);
  ok(await p.locator('.s-sheet button:has-text("רק את ההוצאה")').count() === 1 && await p.locator('.s-sheet button:has-text("את ההוצאה ואת הקבלה")').count() === 1, 'expense with receipt: explicit choice offered');
  await p.click('.s-sheet button:has-text("רק את ההוצאה")'); await p.waitForTimeout(400);
  const r4 = (await rec()).find(r => r.id === 'r4');
  ok(!(await fin()).some(t => t.id === 'e4') && r4 && r4.expenseId === undefined, 'expense only: expense gone, receipt stays in archive without the link');

  // 7. delete expense + receipt together
  await p.click('.s-row-button:has-text("טיב טעם")'); await p.waitForTimeout(300);
  await p.click('.s-sheet button.s-danger:has-text("מחיקה")'); await p.waitForTimeout(200);
  await p.click('.s-sheet button:has-text("את ההוצאה ואת הקבלה")'); await p.waitForTimeout(500);
  ok(!(await fin()).some(t => t.id === 'e5') && !(await rec()).some(r => r.id === 'r5'), 'expense + receipt: both gone');

  // 8. an expense without a receipt deletes directly
  await p.click('.s-row-button:has-text("פז")'); await p.waitForTimeout(300);
  await p.click('.s-sheet button.s-danger:has-text("מחיקה")'); await p.waitForTimeout(400);
  ok(!(await fin()).some(t => t.id === 'e3'), 'expense without receipt: deleted at once');
  ok(errs.length === 0, 'no page errors ' + errs.join('|')); await ctx.close(); }
 await b.close(); console.log(fail ? 'FAILED ' + fail : 'ALL PASS'); process.exit(fail ? 1 : 0); })();
