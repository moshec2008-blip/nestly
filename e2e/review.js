const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
const seed = () => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
  const it = (id,title) => ({id,listName:'',title,quantity:'1',department:'',estimatedPrice:0,buyer:'',notes:'',purchased:false});
  localStorage.setItem('nestly:preview:beit-cohen-shor-shopping-items', JSON.stringify([it('1','חלב'), it('2','לחם')]));
  localStorage.setItem('nestly:preview:beit-cohen-shor-family-tasks', JSON.stringify([{id:'t1',title:'לשלם ארנונה',description:'',owner:'',category:'בית',priority:'medium',status:'open',dueDate:'2026-12-03'}])); };
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts); await ctx.addInitScript(seed);
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'שופרסל', date: new Date().toISOString().slice(0, 10), total: 30, category: 'סופר', items: [] } }) }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // A) home: tick payment task
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('[aria-label="סימון לשלם ארנונה כבוצע"]'); await p.waitForSelector('.s-paid');
  console.log('home task prompt:', await p.locator('.s-paid-title').innerText());
  await p.fill('.s-paid input[aria-label="כמה יצא"]', '450'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('home note:', await p.locator('.s-paid-done').innerText());
  // B) shop, then scan from home -> list must not ask again
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('[aria-label="סימון חלב כנקנה"]'); await p.click('[aria-label="סימון לחם כנקנה"]'); await p.waitForTimeout(300);
  console.log('after shopping, prompt shown:', await p.locator('.s-paid').count());
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  console.log('after scan from home, prompt shown:', await p.locator('.s-paid').count());
  console.log('expenses:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).map(t => t.title + ':' + t.amount + ':' + t.category).join(' | '), FIN));
  // C) shop again; a סופר expense exists today -> offer "this is it"
  await p.fill('input[placeholder="מה צריך לקנות?"]', 'ביצים'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  await p.click('[aria-label="סימון ביצים כנקנה"]'); await p.waitForSelector('.s-paid');
  console.log('hint:', (await p.locator('.s-paid .s-hint').innerText()).replace(/\s+/g, ' '));
  await p.click('text=זו הקנייה הזו — לא לרשום שוב'); await p.waitForTimeout(300);
  console.log('after "this is it": prompt', await p.locator('.s-paid').count(), '| expenses count', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).length, FIN));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
