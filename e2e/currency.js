// Another currency: a trip in dollars → expense $100 = 327 ₪ (Bank of Israel rate); the card's own rate; a receipt from abroad;
// a quick expense in euro; no rate (offline) → type it. Also: the shopping list's WhatsApp button is at the top.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
const stored = (p) => p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN) || '[]').map(t => t.title + ':' + t.amount + (t.foreign ? `(${t.foreign.currency} ${t.foreign.amount} @${t.foreign.rate})` : '')).join(' | '), FIN);
(async () => { const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  let ratesUp = true;
  await ctx.route('**/functions/v1/exchange-rates', r => ratesUp ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3.27, EUR: 3.5405, GBP: 4.2422, THB: 0.0966 }, date: today, sources: ['בנק ישראל'] }) }) : r.abort());
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'Joe Diner', date: today, total: 42.5, category: 'אחר', items: [{ name: 'Burger', quantity: 1, price: 18.5 }] } }) }));
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem('nestly:preview:beit-cohen-shor-shopping-items', JSON.stringify([{id:'s1',listName:'',title:'חלב',quantity:'1',department:'חלב',estimatedPrice:0,buyer:'',notes:'',purchased:false}])); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // shopping: share button visible without scrolling
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  const pill = p.locator('.s-share-pill');
  console.log('whatsapp:', clean(await pill.innerText()), '| in first screen:', await pill.evaluate(e => e.getBoundingClientRect().bottom < innerHeight), '| link ok:', (await pill.getAttribute('href')).startsWith('https://wa.me/'));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/currency-shopping-iPhone.png' });
  // trip in dollars
  await p.goto('http://localhost:3100/trips', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('text=טיול חדש'); await p.fill('input[placeholder="למשל: חופש בצפון"]', 'ניו יורק');
  await p.selectOption('.s-sheet select[aria-label="מטבע הטיול"]', 'USD'); await a11y(p, 'trip form');
  await p.click('text=יצירת הטיול'); await p.waitForTimeout(400);
  await p.click('text=הוצאה בטיול'); await p.waitForTimeout(300);
  await p.keyboard.type('100');
  console.log('trip expense line:', clean(await p.locator('.s-sheet .s-rate-line').innerText()), '| symbol:', await p.locator('.s-sheet .s-currency-pick').inputValue());
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/currency-trip-iPhone.png' });
  await a11y(p, 'trip expense');
  await p.click('text=הוספה לטיול'); await p.waitForTimeout(300);
  await p.click('text=הוצאה בטיול'); await p.waitForTimeout(300); await p.keyboard.type('50');
  await p.click('.s-sheet button:has-text("שער אחר")'); await p.fill('.s-rate-field input', '3.4');
  console.log('card rate line:', clean(await p.locator('.s-sheet .s-rate-line').innerText()));
  await p.click('text=הוספה לטיול'); await p.waitForTimeout(300);
  // receipt from abroad, scanned in the trip
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
  console.log('scan review:', clean(await p.locator('.s-sheet .s-rate-line').innerText()), '| match box:', await p.locator('.s-match').count());
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  await p.locator('.s-sheet button.s-text-button:has-text("סגירה")').click().catch(() => {}); await p.waitForTimeout(300);
  console.log('trip rows:', (await p.locator('.s-row-button .s-row-sub').allInnerTexts()).map(clean).join(' || '));
  console.log('stored:', await stored(p));
  // quick expense in euro on the money screen
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('.s-big-out'); await p.keyboard.type('20'); await p.keyboard.press('Enter'); await p.keyboard.type('ספר באמזון');
  await p.selectOption('.s-sheet .s-currency-pick', 'EUR');
  console.log('quick euro:', clean(await p.locator('.s-sheet .s-rate-line').innerText()), '| line:', clean(await p.locator('.s-quick-details').innerText()));
  await a11y(p, 'quick form euro');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  console.log('money rows with currency:', (await p.locator('.s-row-sub:has-text("€"), .s-row-sub:has-text("$")').allInnerTexts()).map(clean).join(' || '));
  // The trip's receipt is in the trip only.
  console.log('trip receipt in general money:', await p.locator('#receipts .s-row-button').count());
  await p.goBack({ waitUntil: 'networkidle' }); await p.click('section[aria-labelledby=trip-docs-title] .s-row-button >> nth=0'); await p.waitForTimeout(400);
  console.log('receipt sheet total:', clean(await p.locator('.s-sheet .s-detail').first().innerText()));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' });
  // no rate available → the family types it
  ratesUp = false; await p.evaluate(() => localStorage.removeItem('nestly-exchange-rates'));
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('.s-big-out'); await p.keyboard.type('10'); await p.selectOption('.s-sheet .s-currency-pick', 'GBP'); await p.waitForTimeout(600);
  console.log('offline:', clean(await p.locator('.s-sheet .s-rate-line').innerText()), '| save enabled before typing:', await p.locator('.s-sheet button[type=submit]').isEnabled());
  await p.fill('.s-rate-field input', '4.2'); await p.fill('#quick-money-title', 'מתנה');
  console.log('after typing:', clean(await p.locator('.s-sheet .s-rate-line').innerText()), '| enabled:', await p.locator('.s-sheet button[type=submit]').isEnabled());
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
