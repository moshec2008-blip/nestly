// Receipt from its expense: scan → one expense → receipt mark on the row → "פתיחת הקבלה" → original photo, also after reload.
// Also: an old receipt without a photo, and an expense with no receipt (no button).
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'רמי לוי', date: today, total: 187.4, category: 'סופר', items: Array.from({ length: 25 }, (_, i) => ({ name: 'מוצר ארוך מאוד עם שם של שלוש שורות אולי ' + i, quantity: 1, price: 7.5 })) } }) }));
  await ctx.addInitScript(([FIN, REC, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([{id:'old',title:'שופרסל',category:'סופר',amount:99,type:'expense',date:today,status:'done',source:'receipt_scan'},{id:'p',title:'פז',category:'רכב',amount:250,type:'expense',date:today,status:'done'}]));
    localStorage.setItem(REC, JSON.stringify([{id:'r-old',merchant:'שופרסל',date:today,total:99,items:[{name:'חלב',price:6.9,quantity:1}],expenseId:'old'}])); }, [FIN, REC, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  console.log('installments offer in review:', await p.locator('text=שולם בתשלומים?').count());
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  console.log('expenses 187.4:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).filter(t => t.amount === 187.4).length, FIN));
  console.log('jump link:', clean(await p.locator('.s-entry-receipts').innerText()));
  const rowMark = (t) => p.locator(`.s-row-button:has-text("${t}") .s-has-receipt`).count();
  console.log('receipt marks: רמי לוי', await rowMark('רמי לוי'), '| שופרסל', await rowMark('שופרסל'), '| פז', await rowMark('פז'));
  await p.click('.s-row-button:has-text("רמי לוי")'); await p.waitForTimeout(400);
  console.log('new expense button:', clean(await p.locator('.s-sheet button:has-text("פתיחת הקבלה")').innerText()));
  await a11y(p, 'expense sheet');
  await p.click('.s-sheet button:has-text("פתיחת הקבלה")'); await p.waitForSelector('text=צילום הקבלה המקורי');
  await p.click('text=צילום הקבלה המקורי'); const img = p.locator('img.s-receipt-photo'); await img.waitFor();
  console.log('photo after reload px:', await img.evaluate(i => i.naturalWidth + 'x' + i.naturalHeight), '| items listed:', await p.locator('.s-scan-items li').count());
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/receipt-open-iPhone.png' });
  await a11y(p, 'receipt sheet');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('.s-row-button:has-text("שופרסל")'); await p.waitForTimeout(400);
  console.log('old expense button:', clean(await p.locator('.s-sheet button:has-text("פתיחת הקבלה")').innerText()));
  await p.click('.s-sheet button:has-text("פתיחת הקבלה")'); await p.waitForTimeout(400);
  console.log('old receipt:', clean(await p.locator('.s-sheet .s-hint').last().innerText()));
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('.s-row-button:has-text("פז")'); await p.waitForTimeout(400);
  console.log('no-receipt expense button:', await p.locator('.s-sheet button:has-text("פתיחת הקבלה")').count());
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('.s-entry-receipts'); await p.waitForTimeout(600);
  console.log('archive in view after jump:', await p.locator('#receipts').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }));
  await p.click('.s-big-out'); await p.waitForTimeout(300);
  console.log('quick expense focus:', await p.evaluate(() => document.activeElement && document.activeElement.id));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
