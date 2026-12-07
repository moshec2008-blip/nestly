// "להציץ בלי להתחבר": from the sign-in screen (fresh browser, like a private window) into a sample family;
// check a shopping item; a sample receipt read by "AI"; nothing goes to the server; a real account's data
// in another tab is untouched; leaving erases the look. Run against a normal build (not the preview flag).
const { chromium, devices } = require('playwright');
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  const serverCalls = []; ctx.on('request', r => { if (/supabase\.co\/(rest|functions)/.test(r.url())) serverCalls.push(r.url().split('?')[0].split('.co')[1]); });
  // A "signed-in" device: its real family data sits in its own scope.
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1');
    localStorage.setItem('nestly-active-user-scope', 'family-real');
    localStorage.setItem('nestly:family-real:beit-cohen-shor-shopping-items', JSON.stringify([{id:'r1',listName:'',title:'פריט אמיתי',quantity:'1',department:'',estimatedPrice:0,buyer:'',notes:'',purchased:false}]));
    for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const peekBtn = p.locator('text=להציץ בלי להתחבר');
  console.log('sign-in shows peek:', await peekBtn.count() > 0, '|', (await p.locator('text=אפשר לנסות עם נתוני דוגמה').count()) > 0);
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/peek-signin-iPhone.png' });
  await peekBtn.click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(800);
  console.log('title:', (await p.locator('.s-title').innerText()), '| banner:', (await p.locator('.s-peek-label').innerText()));
  console.log('home week:', (await p.locator('.h-reminder-title').allInnerTexts()).join(', '));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/peek-home-iPhone.png' });
  // shopping: check an item
  await p.click('.s-tabbar >> text=קניות'); await p.waitForTimeout(500);
  await p.click('[aria-label="סימון חלב כנקנה"]'); await p.waitForTimeout(400);
  console.log('checked in peek:', await p.evaluate(() => JSON.parse(localStorage.getItem('nestly:peek:beit-cohen-shor-shopping-items')).filter(i => i.purchased).map(i => i.title).join(',')));
  // sample receipt
  await p.click('.s-tabbar >> text=כספים'); await p.waitForTimeout(500);
  await p.click('[data-tour="scan"]'); await p.waitForTimeout(200);
  console.log('while loading:', await p.locator('.s-sheet .s-scan-wait p').first().innerText());
  await p.waitForTimeout(1300);
  console.log('receipt read:', (await p.locator('.s-sheet .s-amount input').inputValue()), '|', await p.evaluate(() => [...document.querySelectorAll('.s-sheet input')].some(i => i.value === 'הסופר השכונתי')), '| items:', await p.locator('.s-sheet input[type=checkbox], .s-sheet .s-check').count());
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/peek-receipt-iPhone.png' });
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes', { timeout: 8000 }).catch(() => {});
  // Open the saved receipt: its sheet stays open until leaving (the demo bar must still work).
  await p.click('.s-sheet >> text=לראות את הקבלה'); await p.waitForTimeout(800);
  await p.waitForTimeout(1200);
  console.log('receipt sheet stays open:', await p.locator('.s-sheet h2').allInnerTexts());
  console.log('saved in peek:', await p.evaluate(() => JSON.parse(localStorage.getItem('nestly:peek:beit-cohen-shor-finance-transactions')).length), 'transactions');
  // separation
  const real = () => p.evaluate(() => ({ scope: localStorage.getItem('nestly-active-user-scope'), items: JSON.parse(localStorage.getItem('nestly:family-real:beit-cohen-shor-shopping-items')).map(i => i.title + (i.purchased ? '✓' : '')).join(',') }));
  console.log('real account untouched:', JSON.stringify(await real()));
  const other = await ctx.newPage(); await other.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await other.waitForTimeout(600);
  console.log('other tab: not peeking:', await other.locator('.s-peek-banner').count() === 0, '| peek flag:', await other.evaluate(() => sessionStorage.getItem('nestly-peek')));
  await other.close();
  console.log('server calls while peeking:', serverCalls.length ? serverCalls.join(' ') : 'none');
  // leave: one tap on the demo bar, with the receipt sheet open
  const geo = await p.evaluate(() => ({ open: !!document.querySelector('.s-sheet'), barBottom: Math.round(document.querySelector('.s-peek-banner').getBoundingClientRect().bottom), sheetTop: Math.round(document.querySelector('.s-sheet')?.getBoundingClientRect().top ?? -1) }));
  console.log('before leaving: sheet open:', geo.open, '| sheet starts below the bar:', geo.sheetTop >= geo.barBottom, JSON.stringify(geo));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/peek-receipt-open-iPhone.png' });
  await p.click('.s-peek-banner >> text=למסך הכניסה'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(600);
  console.log('after leaving: sign-in shown:', await p.locator('text=להציץ בלי להתחבר').count() > 0, '| peek data left:', await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('nestly:peek:')).length), '| real:', JSON.stringify(await real()));
  console.log('errors:', errs.length ? errs.join(' / ') : 'none'); await ctx.close();
 }
 await b.close(); })();
