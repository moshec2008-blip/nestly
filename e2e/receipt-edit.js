// Receipt sheet: edit (expense follows), delete receipt only (expense stays), delete both.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 const ctx = await b.newContext({ ...devices['iPhone 14'] });
 await ctx.addInitScript(([FIN, REC, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
  localStorage.setItem(FIN, JSON.stringify([{id:'e1',title:'שופרסל',category:'סופר',amount:99,type:'expense',date:today,status:'done',source:'receipt_scan'},{id:'e2',title:'רמי לוי',category:'סופר',amount:40,type:'expense',date:today,status:'done',source:'receipt_scan'}]));
  localStorage.setItem(REC, JSON.stringify([{id:'r1',merchant:'שופרסל',date:today,total:99,items:[{name:'חלב',price:6.9,quantity:1}],expenseId:'e1'},{id:'r2',merchant:'רמי לוי',date:today,total:40,items:[{name:'לחם',price:8,quantity:1}],expenseId:'e2'}])); }, [FIN, REC, today]);
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 const read = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), k);
 await p.goto('http://localhost:3100/finance#receipts', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
 // edit
 await p.click('#receipts .s-row-button:has-text("שופרסל")'); await p.waitForTimeout(300);
 await p.click('.s-sheet button:has-text("עריכת הקבלה")');
 await p.fill('.s-sheet input[aria-label="שם העסק"]', 'מגה'); await p.fill('.s-sheet input[aria-label="סה״כ"]', '120.5');
 await p.click('.s-sheet button:has-text("שמירת השינויים")'); await p.waitForTimeout(400);
 const rec = (await read(REC)).find(r => r.id === 'r1'), exp = (await read(FIN)).find(t => t.id === 'e1');
 console.log('edit receipt:', rec.merchant, rec.total, '| expense:', exp.title, exp.amount);
 console.log('sheet shows total:', clean(await p.locator('.s-sheet .s-detail').first().innerText()));
 await p.screenshot({ path: __dirname + '/out/receipt-edit.png' });
 // delete receipt only
 await p.click('.s-sheet button:has-text("מחיקת הקבלה")'); await p.waitForTimeout(200);
 await p.click('.s-sheet button:has-text("מחיקת הקבלה בלבד")'); await p.waitForTimeout(400);
 console.log('after delete-only: receipts', (await read(REC)).map(r => r.id).join(','), '| expenses', (await read(FIN)).map(t => t.id).join(','), '| sheet open:', await p.locator('.s-sheet').count());
 // delete both
 await p.click('#receipts .s-row-button:has-text("רמי לוי")'); await p.waitForTimeout(300);
 await p.click('.s-sheet button:has-text("מחיקת הקבלה")'); await p.waitForTimeout(200);
 await p.click('.s-sheet button:has-text("וגם ההוצאה")'); await p.waitForTimeout(400);
 console.log('after delete-both: receipts', (await read(REC)).length, '| expenses', (await read(FIN)).map(t => t.id).join(','));
 console.log('errors:', errs.join('|') || 'none'); await b.close(); })();
