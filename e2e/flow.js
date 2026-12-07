const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
async function a11y(p, label) { if (!axe) return; await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'שופרסל דיל', date: '2026-12-03', total: 214.6, category: 'סופר', items: [{name:'חלב',quantity:2,price:13.8,department:'מוצרי חלב וביצים'},{name:'לחם',quantity:1,price:9.9},{name:'עגבניות',quantity:1.2,unit:'kg',price:10.8}] } }) }));
  await ctx.addInitScript(([FIN]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','money','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([{id:'i',title:'משכורת',category:'משכורת',amount:12000,type:'income',date:'2026-12-01',status:'done'},{id:'p',title:'פז',category:'רכב',amount:250,type:'expense',date:'2026-11-20',status:'done'}])); }, [FIN]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // 1) receipt in hand -> scan from home
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/flow-review.png' });
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  console.log('outcomes:', (await p.locator('.s-outcomes li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join(' || '));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/flow-saved.png' });
  await a11y(p, 'saved sheet');
  await p.click('text=לראות את הקבלה'); await p.waitForURL('**/finance'); await p.waitForSelector('text=צילום הקבלה המקורי');
  console.log('opened sheet title:', await p.locator('.s-sheet-header h2').last().innerText());
  console.log('sheet hint:', await p.locator('.s-sheet .s-hint').first().innerText());
  await p.click('text=צילום הקבלה המקורי'); const img = p.locator('img.s-receipt-photo'); await img.waitFor();
  console.log('photo px:', await img.evaluate(i => i.naturalWidth + 'x' + i.naturalHeight));
  await a11y(p, 'receipt sheet');
  // 2) reload: still there, expense once
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  const n = await p.evaluate(([FIN, REC]) => ({ exp: JSON.parse(localStorage.getItem(FIN)).filter(t => t.amount === 214.6).length, rec: JSON.parse(localStorage.getItem(REC)).length, regs: JSON.parse(localStorage.getItem('nestly:preview:nestly-shopping-regulars') || '[]').length }), [FIN, REC]);
  console.log('after reload: expenses 214.6 =', n.exp, '| receipts =', n.rec, '| regulars =', n.regs, '| Dec list has it:', await p.locator('[data-tour="receipts"] .s-row:has-text("שופרסל")').count());
  // 3) quick expense from the center plus
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('.s-tab-add'); await p.click('.s-choice:has-text("הוצאה"):not(:has-text("סריקת"))');
  await p.keyboard.type('120'); await p.keyboard.press('Enter'); await p.keyboard.type('פז רמת גן');
  console.log('quick line:', await p.locator('.s-quick-details').innerText());
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/flow-quick.png' });
  await a11y(p, 'quick expense');
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const q = await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).find(t => t.amount === 120), FIN);
  console.log('quick saved:', q && `${q.title} / ${q.category} / ${q.date}`, '| taps: plus, expense, type amount, Enter, type title, Enter');
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await a11y(p, '/finance');
  if (name === 'iPhone') { await p.locator('text=מה היה החודש').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/out/flow-fin.png' }); }
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
