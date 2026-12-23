// Outside review, round 2: money actions before planning tools; the shared sheet keeps focus inside and returns it;
// installments say what this month counts; a refund straight from the expense; the rate of another day is an "estimate".
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/functions/v1/exchange-rates', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3.27, EUR: 3.54 }, date: today, sources: ['בנק ישראל'] }) }));
  await ctx.addInitScript(([FIN, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([{id:'e1',type:'expense',title:'נעליים',amount:300,category:'ביגוד',date:today,status:'done'}])); }, [FIN, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  // 1. order: daily actions before the budget card
  const order = await p.evaluate(() => { const a = document.querySelector('[data-tour="money-buttons"]'), s = document.querySelector('[data-tour="scan"]'), all = [...document.querySelectorAll('.s-stack > *')];
    const budget = all.findIndex(e => /תקציב/.test(e.textContent || '') && e.matches('section, .s-card'));
    return { actions: all.indexOf(a), budget }; });
  console.log('actions before budget:', order.actions >= 0 && (order.budget < 0 || order.actions < order.budget), JSON.stringify(order));
  // 2. sheet focus: amount focused; Tab stays inside; Escape returns focus to the button
  await p.click('.s-big-out'); await p.waitForTimeout(300);
  console.log('focus starts on amount:', await p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.id));
  let inside = true; for (let i = 0; i < 25; i++) { await p.keyboard.press('Tab'); inside = inside && await p.evaluate(() => !!document.activeElement?.closest('.s-sheet')); }
  console.log('Tab stays in sheet:', inside);
  // installments: what this month counts
  await p.click('.s-sheet .s-amount input'); await p.keyboard.type('600');
  await p.click('.s-quick-details'); await p.click('.s-sheet .s-chip:text-is("3")'); await p.waitForTimeout(200);
  console.log('installments hint:', clean(await p.locator('.s-sheet .s-hint:has-text("תשלומים")').first().innerText()));
  p.once('dialog', d => d.accept()); // something was typed: closing asks first
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  console.log('focus back on button:', await p.evaluate(() => document.activeElement?.className.includes('s-big-out')));
  // 3. refund from the expense
  await p.click('.s-summary-row:has-text("ביגוד")'); await p.waitForTimeout(300); await p.click('.s-sheet .s-row-button:has-text("נעליים")'); await p.waitForTimeout(400);
  await p.click('.s-sheet button:has-text("קיבלתם החזר")'); await p.fill('.s-refund-inline input', '120');
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/review2-refund-iPhone.png' });
  await a11y(p, 'refund');
  await p.click('.s-sheet button:has-text("שמירת ההחזר")'); await p.waitForTimeout(400);
  console.log('stored:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).map(t => `${t.type}:${t.title}:${t.amount}${t.refundOf ? ' refundOf ' + t.refundOf : ''}`).join(' | '), FIN));
  console.log('month expense now:', clean(await p.locator('.s-hero-split').innerText()));
  // 4. rate of another day = estimate (a trip in dollars, expense dated yesterday)
  await p.goto('http://localhost:3100/trips', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('text=טיול חדש'); await p.fill('input[placeholder="למשל: חופש בצפון"]', 'לונדון');
  await p.selectOption('.s-sheet select[aria-label="מטבע הטיול"]', 'USD'); await p.click('text=יצירת הטיול'); await p.waitForTimeout(400);
  await p.click('text=הוצאה בטיול'); await p.waitForTimeout(300); await p.keyboard.type('100');
  console.log('today:', clean(await p.locator('.s-sheet .s-rate-line').innerText()));
  await p.fill('.s-sheet input[type=date]', yesterday); await p.waitForTimeout(200);
  console.log('yesterday:', clean(await p.locator('.s-sheet .s-rate-line').innerText()));
  console.log('errors:', errs.length ? errs.join(' / ') : 'none'); await ctx.close();
 }
 await b.close(); })();
