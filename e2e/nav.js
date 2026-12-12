// Back button and keyboard: trip details are a history step; Back closes an open sheet (asks first if something
// was typed) and stays on the screen; × takes back the step; the personal menu works with the keyboard.
const { chromium, devices } = require('playwright');
const path = () => location.pathname + location.search;
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem('nestly:preview:beit-cohen-shor-finance-trips', JSON.stringify([{id:'t1',name:'אילת',budget:3000,createdAt:'2026-12-01T10:00:00Z'}])); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const where = async () => (await p.evaluate(path)) + (await p.locator('.s-sheet').count() ? ' [sheet open]' : '');
  const w = () => p.waitForTimeout(400);
  // 1. trips
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await w();
  await p.click('.s-planning-toggle'); await p.click('.s-trips-link'); await w();
  await p.click('text=אילת'); await w(); console.log('trip opened:', await where());
  await p.goBack(); await w(); console.log('Back →', await where(), '| list shown:', await p.locator('text=טיול חדש').count() > 0);
  await p.goForward(); await w(); console.log('Forward →', await where(), '| detail shown:', await p.locator('text=כל הטיולים').count() > 0);
  await p.click('text=כל הטיולים'); await w(); console.log('"all trips" →', await where());
  await p.goBack(); await w(); console.log('Back →', await where());
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' }); await w();
  console.log('direct link:', await where(), '| detail:', await p.locator('text=כל הטיולים').count() > 0);
  await p.click('text=כל הטיולים'); await w(); console.log('"all trips" →', await where());
  await p.goBack(); await w(); console.log('Back →', await where());
  // 2. sheet + Back
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await w();
  await p.click('.s-tabbar >> text=כספים'); await w();
  await p.click('.s-big-out'); await w(); console.log('expense sheet:', await where());
  await p.goBack(); await w(); console.log('Back (empty) →', await where());
  await p.click('.s-big-out'); await w(); await p.keyboard.type('85');
  p.once('dialog', d => { console.log('  asks:', d.message()); d.dismiss(); });
  await p.goBack(); await w(); console.log('Back (typed, keep) →', await where(), '| amount kept:', await p.locator('.s-sheet .s-amount input').inputValue());
  p.once('dialog', d => d.accept());
  await p.keyboard.press('Escape'); await w(); console.log('Escape (typed, accept) →', await where(), '| focus on הוצאה:', await p.evaluate(() => document.activeElement?.className.includes('s-big-out')));
  await p.click('.s-big-out'); await w(); await p.click('.s-sheet [aria-label="סגירה"]'); await w(); console.log('× →', await where());
  await p.goBack(); await w(); console.log('Back after × →', await where());
  // 3. menu
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await w();
  await p.focus('.s-avatar'); await p.keyboard.press('Enter'); await w();
  const focused = () => p.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 20));
  console.log('menu open, focus:', await focused()); await p.keyboard.press('ArrowDown'); console.log('ArrowDown:', await focused());
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); console.log('ArrowUp×2 (wraps):', await focused());
  await p.keyboard.press('Escape'); await w();
  console.log('Escape: menu closed:', await p.locator('.s-menu').count() === 0, '| focus on menu button:', await p.evaluate(() => document.activeElement?.getAttribute('aria-label')));
  await p.keyboard.press('Enter'); await w(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await w();
  console.log('Enter on 2nd item →', await where());
  console.log('errors:', errs.length ? errs.join(' / ') : 'none'); await ctx.close();
 }
 await b.close(); })();
