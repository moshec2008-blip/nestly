const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const exp = (p) => p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN) || '[]').map(t => `${t.title}:${t.amount}:${t.category}`).join(' | '), FIN);
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','shopping','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    const it = (id,title,q) => ({id,listName:'',title,quantity:q,department:'',estimatedPrice:0,buyer:'',notes:'',purchased:false});
    localStorage.setItem('nestly:preview:beit-cohen-shor-shopping-items', JSON.stringify([it('1','חלב','2'), it('2','לחם','1'), it('3','במבה','1')]));
    localStorage.setItem('nestly:preview:nestly-shopping-regulars', JSON.stringify([{id:'r1',title:'חלב',timesBought:3,usualQuantity:2,department:'מוצרי חלב וביצים',prices:[{price:6.9,date:'2026-11-20'}]},{id:'r2',title:'לחם',timesBought:3,usualQuantity:1,department:'לחם ומאפים',prices:[{price:9.9,date:'2026-11-20'}]}]));
    localStorage.setItem('nestly:preview:beit-cohen-shor-family-tasks', JSON.stringify([{id:'t1',title:'לשלם ארנונה',description:'',owner:'',category:'בית',priority:'medium',status:'open',dueDate:'2026-12-03'},{id:'t2',title:'לקנות מתנה לסבתא',description:'',owner:'',category:'בית',priority:'medium',status:'open',dueDate:''}])); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('[aria-label="סימון חלב כנקנה"]'); await p.click('[aria-label="סימון לחם כנקנה"]'); await p.waitForTimeout(300);
  console.log('with 1 left -> finish button:', await p.locator('.s-finish').count(), '| prompt:', await p.locator('.s-paid').count());
  await p.click('.s-finish'); await p.waitForSelector('.s-paid');
  console.log('prompt:', (await p.locator('.s-paid-title').innerText()), '|', await p.locator('.s-paid .s-hint').innerText(), '| placeholder', await p.locator('.s-paid input[aria-label="כמה יצא"]').getAttribute('placeholder'));
  if (name === 'iPhone') { await p.locator('.s-paid').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/out/paid-shop.png' }); }
  await a11y(p, '/shopping prompt');
  await p.fill('.s-paid input[aria-label="כמה יצא"]', '24.5'); await p.fill('.s-paid input[aria-label="איפה קניתם"]', 'מכולת השכונה');
  await p.click('.s-paid button[type=submit]'); await p.waitForTimeout(300);
  console.log('done line:', await p.locator('.s-paid-done').innerText(), '| prompt left:', await p.locator('.s-paid').count());
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  console.log('after reload prompt/finish:', await p.locator('.s-paid').count(), await p.locator('.s-finish').count(), '| expenses:', await exp(p));
  // tasks
  await p.goto('http://localhost:3100/tasks', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.locator('li:has-text("לקנות מתנה לסבתא") button').first().click(); await p.waitForTimeout(200);
  console.log('ordinary task prompt:', await p.locator('.s-paid').count());
  await p.locator('li:has-text("לשלם ארנונה") button').first().click(); await p.waitForSelector('.s-paid');
  console.log('task prompt:', await p.locator('.s-paid-title').innerText(), '|', await p.locator('.s-paid .s-hint').innerText());
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/paid-task.png' });
  await a11y(p, '/tasks prompt');
  await p.fill('.s-paid input[aria-label="כמה יצא"]', '450'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('task done line:', await p.locator('.s-paid-done').innerText(), '| expenses:', await exp(p));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
