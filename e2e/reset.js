// Reset: owner-only menu item → step 1 (what will be deleted) → step 2 type "אני מאשר" → a clean app.
const { chromium, devices } = require('playwright');
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem('nestly:preview:beit-cohen-shor-shopping-items', JSON.stringify([{id:'s1',listName:'',title:'חלב',quantity:'1',department:'',estimatedPrice:0,buyer:'',notes:'',purchased:false}]));
    localStorage.setItem('nestly:preview:beit-cohen-shor-finance-transactions', JSON.stringify([{id:'e1',type:'expense',title:'סופר',amount:300,category:'סופר',date:'2026-12-01',status:'done'}])); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const counts = () => p.evaluate(() => ['shopping-items','finance-transactions'].map(k => k + ':' + JSON.parse(localStorage.getItem('nestly:preview:beit-cohen-shor-' + k) || '[]').length).join(' '));
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  console.log('before:', await counts());
  await p.click('.s-avatar'); await p.click('.s-menu >> text=איפוס האפליקציה'); await p.waitForTimeout(300);
  console.log('step 1:', (await p.locator('.s-sheet .s-label').first().innerText()));
  await p.click('.s-sheet >> text=הבנתי, להמשך');
  const btn = p.locator('.s-sheet button:text-is("איפוס")');
  console.log('button disabled before typing:', await btn.isDisabled());
  await p.keyboard.type('אני'); console.log('disabled with partial text:', await btn.isDisabled());
  await p.keyboard.type(' מאשר'); console.log('enabled with "אני מאשר":', !(await btn.isDisabled()));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/reset-iPhone.png' });
  await btn.click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(500);
  console.log('after:', await counts(), '| at:', await p.evaluate(() => location.pathname));
  console.log('errors:', errs.length ? errs.join(' / ') : 'none'); await ctx.close();
 }
 await b.close(); })();
