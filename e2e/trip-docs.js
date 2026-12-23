// A flight ticket kept in a trip: read → review → file, expense and reminders; found again; no double expense. (Made-up ticket.)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const K = (k) => 'nestly:preview:' + k;
const FIN = K('beit-cohen-shor-finance-transactions'), TRIPS = K('beit-cohen-shor-finance-trips'), TASKS = K('beit-cohen-shor-family-tasks');
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const TICKET = { isTravel: true, kind: 'flight', title: 'טיסה לקרקוב', bookingRef: 'ABC123', passengers: ['ISRAELI ISRAEL'], baggage: 'ללא מזוודה בבטן המטוס', issueDate: day(-1), total: 400.5, currency: 'USD', flights: [
  { number: 'XX101', from: 'TLV', fromCity: 'תל אביב', to: 'KRK', toCity: 'קרקוב', terminal: 'TERMINAL 3', departDate: day(20), departTime: '05:40', arriveDate: day(20), arriveTime: '08:35', durationMinutes: 235 },
  { number: 'XX102', from: 'KRK', fromCity: 'קרקוב', to: 'TLV', toCity: 'תל אביב', departDate: day(24), departTime: '23:55', arriveDate: day(25), arriveTime: '04:25', durationMinutes: 210 } ] };
(async () => {
  const b = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    console.log('==', scheme);
    const ctx = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme });
    await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3 }, date: day(-1), sources: ['בנק ישראל'] }) }));
    let ok = true, mode = '';
    await ctx.route('**/functions/v1/scan-receipt', (r) => { mode = r.request().postDataJSON().mode;
      return ok ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: TICKET }) }) : r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"עמוס כרגע."}' }); });
    await ctx.addInitScript(({ FIN, TRIPS, TASKS }) => {
      if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1');
      localStorage.setItem('nestly-active-user-scope', 'preview');
      for (const s of ['home','money','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
      localStorage.setItem(FIN, '[]'); localStorage.setItem(TASKS, '[]');
      localStorage.setItem(TRIPS, JSON.stringify([{ id: 't1', name: 'קרקוב', createdAt: '2026-01-01' }]));
    }, { FIN, TRIPS, TASKS });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), k);
    const a11y = async (label) => { if (!axe) return; await p.addScriptTag({ content: axe });
      const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].target.join(' ')));
      check(!v.length, 'axe ' + label, v.join(' | ')); };
    const pdf = { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 made up') };
    const upload = async () => { await p.setInputFiles('input[aria-label="קובץ של מסמך נסיעה"]', pdf); await p.waitForSelector('text=שמירה בטיול'); await p.waitForTimeout(400); };
    await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
    await upload();
    check(mode === 'travel', 'asks for a travel reading');
    check((await get(FIN)).length === 0 && !(await get(TRIPS))[0].docs, 'nothing kept before approval');
    check(await p.isVisible('text=משך הטיסה 3:55') && await p.isVisible('text=משך הטיסה 3:30'), 'durations by local clocks');
    await p.screenshot({ path: `e2e/out/trip-docs-review-${scheme}.png`, fullPage: false }); await a11y('review');
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.td-box input')].every(i => { const r = i.getBoundingClientRect(), f = i.closest('.td-box').getBoundingClientRect(); return r.left >= f.left - 1 && r.right <= f.right + 1; })), 'fields fit the screen');
    await p.click('text=שמירה בטיול'); await p.waitForSelector('text=הטיסה הבאה');
    const [tx] = await get(FIN), [trip] = await get(TRIPS), tasks = await get(TASKS);
    check(tx?.amount === 1201.5 && tx.foreign?.amount === 400.5 && tx.tripCategory === 'טיסות' && tx.tripId === 't1', 'expense in shekels and dollars', JSON.stringify(tx));
    check(trip.docs?.length === 1 && trip.docs[0].expenseId === tx.id && trip.docs[0].files.length === 1 && trip.startDate === day(20) && trip.endDate === day(25), 'document linked, trip dates filled');
    check(tasks.length === 4 && tasks.some(t => t.time === '02:40' && t.dueDate === day(20)) && tasks.some(t => t.time === '20:55' && t.timeZone === 'Europe/Warsaw'), 'four reminders');
    await p.waitForTimeout(400); await p.screenshot({ path: `e2e/out/trip-docs-trip-${scheme}.png` }); await a11y('trip');
    await p.reload({ waitUntil: 'networkidle' });
    await p.click('.td-next'); const link = await p.waitForSelector('text=פתיחת המסמך המקורי');
    const kept = await p.evaluate(async (u) => { const r = await fetch(u); return (await r.blob()).type + ' ' + (await (await fetch(u)).text()).slice(0, 8); }, await link.getAttribute('href'));
    check(kept === 'application/pdf %PDF-1.4', 'original opens after reload', kept);
    await p.waitForTimeout(400); await p.screenshot({ path: `e2e/out/trip-docs-doc-${scheme}.png` }); await a11y('document');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await upload();
    check(await p.isVisible('text=כבר שמור בטיול') && await p.isVisible('text=כבר רשום'), 'same ticket again is recognised');
    await p.click('text=שמירה בטיול'); await p.waitForTimeout(500);
    check((await get(FIN)).length === 1, 'no double expense');
    p.on('dialog', (d) => d.accept());
    await p.click('.s-row:has-text("הזמנה ABC123")'); await p.click('text=מחיקת המסמך'); await p.waitForTimeout(400);
    check((await get(TRIPS))[0].docs.length === 1 && (await get(FIN)).length === 1, 'delete removes the document, keeps the expense');
    ok = false; await upload();
    check(await p.isVisible('text=עמוס כרגע'), 'reading failed: can still be filled by hand');
    await p.fill('input[placeholder="למשל: טיסה לרומא"]', 'ביטוח'); await p.click('text=שמירה בטיול'); await p.waitForTimeout(500);
    check((await get(TRIPS))[0].docs.length === 2 && (await get(FIN)).length === 1, 'kept with no expense');
    check(!errs.length, 'no page errors', errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
