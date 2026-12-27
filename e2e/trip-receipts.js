// Every scanned receipt is in its trip (all pages, PDF, next/previous) and in money; one ticket recorded in three currencies is pointed out. Made-up data.
const { chromium, devices } = require('playwright'); const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const K = (k) => 'nestly:preview:' + k, FIN = K('beit-cohen-shor-finance-transactions'), TRIPS = K('beit-cohen-shor-finance-trips'), REC = K('nestly-receipts');
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); let fails = 0;
(async () => { const b = await chromium.launch(); await Promise.all(['light', 'dark'].map(async (scheme) => {
  const check = (ok, l, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${scheme}: ${l}${ok ? '' : ' — ' + x}`); };
  const ctx = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme });
  await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3, PLN: 0.811 }, date: day(0), sources: ['בנק ישראל'] }) }));
  let answer = {}; await ctx.route('**/functions/v1/scan-receipt', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: answer }) }));
  const e = (id, title, amount, cat, foreign) => ({ id, title, amount, category: 'טיולים', type: 'expense', status: 'done', date: day(-1), tripId: 't1', tripCategory: cat, ...(foreign ? { foreign } : {}) });
  const r = (id, merchant, n, rest) => ({ id, merchant, date: day(-n), total: 40, items: [], scannedAt: day(-n), ...rest });
  const seed = { [TRIPS]: [{ id: 't1', name: 'קרקוב', currency: 'PLN', createdAt: '2026-01-01' }],
    [FIN]: [e('usd', 'טיסה', 1201.5, 'טיסות', { currency: 'USD', amount: 400.5, rate: 3 }), e('pln', 'EXAMPLE AIR', 1201.78, 'טיסות', { currency: 'PLN', amount: 1481.85, rate: 0.811 }), e('ils', 'EXAMPLE AIR', 1481.85, 'טיסות'), e('food', 'מאפייה', 32, 'אוכל')],
    [REC]: [r('r1', 'מאפייה', 1, { expenseId: 'food', photos: ['local:r1-1', 'local:r1-2'] }), r('r2', 'EXAMPLE AIR', 2, { expenseId: 'ils', photos: ['local:r2-1'] }), r('r3', 'מכולת בבית', 40, {}), ...Array.from({ length: 9 }, (_, i) => r('h' + i, 'חנות ' + i, 60 + i, {}))] };
  await ctx.addInitScript((seed) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview');
    for (const s of ['home','money','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (x) => errs.push(x.message)); p.on('dialog', (d) => d.accept());
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);
  const a11y = async (l) => { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe }); const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].target.join(' '))); check(!v.length, 'axe ' + l, v.join(' | ')); };
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
  await p.evaluate(async () => { const db = await new Promise((res) => { const q = indexedDB.open('nestly-receipt-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('photos'); q.onsuccess = () => res(q.result); });
    const c = document.createElement('canvas'); c.width = 200; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#eee'; g.fillRect(0, 0, 200, 300); const img = await new Promise((res) => c.toBlob(res, 'image/jpeg'));
    const s = db.transaction('photos', 'readwrite').objectStore('photos'); s.put(img, 'local:r1-1'); s.put(img, 'local:r1-2'); s.put(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'local:r2-1'); await new Promise((res) => { s.transaction.oncomplete = res; }); db.close(); });
  const docs = p.locator('section[aria-labelledby=trip-docs-title]');
  check(await docs.locator('.s-row-button').count() === 2 && !(await docs.innerText()).includes('מכולת בבית'), 'the trip lists its own receipts only', await docs.innerText());
  await p.screenshot({ path: `e2e/out/trip-receipts-${scheme}.png`, fullPage: true }); await a11y('trip');
  await docs.locator('.s-row-button', { hasText: 'מאפייה' }).click(); await p.locator('.s-receipt-photo').nth(1).waitFor({ timeout: 5000 }).catch(() => {});
  check(await p.locator('.s-receipt-photo').count() === 2, 'all photos of a long receipt are shown at once'); await a11y('receipt'); await p.screenshot({ path: `e2e/out/trip-receipt-open-${scheme}.png` });
  await p.click('text=הבאה'); check(await p.locator('a:has-text("PDF")').waitFor({ timeout: 5000 }).then(() => true, () => false) && await p.isVisible('text=קבלה 2 מתוך 2'), 'next receipt; a PDF opens as a file');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('.s-row-button:has-text("אוכל ·")'); await p.click('text=פתיחת הקבלה'); check(await p.locator('.s-receipt-photo').first().waitFor({ timeout: 5000 }).then(() => true, () => false), 'opened from the expense'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // one ticket in three currencies
  await p.click('.t-doubles'); check(await p.locator('.t-double').count() === 3, 'the three entries are shown together'); await a11y('doubles'); await p.screenshot({ path: `e2e/out/trip-doubles-${scheme}.png` });
  await p.locator('.t-double', { hasText: 'נרשם בשקלים' }).getByText('מחיקה').click(); await p.waitForTimeout(300); await p.click('text=מה שנשאר נכון'); await p.waitForTimeout(400);
  check((await get(FIN)).map((t) => t.id).join() === 'usd,pln,food' && await p.locator('.t-doubles').count() === 0, 'one removed, the rest confirmed, no more notice');
  check(await docs.locator('.s-row-button').count() === 2, 'its receipt stays in the trip');
  // a new ticket without a currency, then the known price in dollars
  answer = { isTravel: true, kind: 'flight', title: 'טיסה', passengers: [], total: 999.5, currency: '', flights: [], files: [] };
  const up = async () => { await p.setInputFiles('input[aria-label="קובץ של מסמך נסיעה"]', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }); await p.waitForSelector('text=שמירה בטיול'); await p.waitForTimeout(500); };
  await up(); check(await p.isVisible('text=לא מצאנו במסמך באיזה מטבע') && await p.isDisabled('button:has-text("שמירה בטיול")'), 'no currency on the ticket: it is asked, not guessed'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.reload({ waitUntil: 'networkidle' }); await p.evaluate(([k]) => { const f = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(f.filter((t) => t.id !== 'usd'))); }, [FIN]); await p.reload({ waitUntil: 'networkidle' });
  answer = { ...answer, total: 400.5, currency: 'USD' }; await up(); check(await p.isVisible('text=נראה שזה אותו מחיר במטבע אחר'), 'the same ticket in another currency is recognised'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // money: all receipts
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); const all = p.locator('#receipts');
  check(await all.locator('.s-row-button').count() === 8, 'money: newest receipts of all months'); await all.getByText('עוד קבלות').click(); check(await all.locator('.s-row-button').count() === 10 && await all.locator('text=2 קבלות של טיולים שמורות בטיולים').isVisible(), 'money: every receipt but those of trips');
  await a11y('money'); check(!errs.length, 'no page errors', errs.join('|'));
})); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0); })();
