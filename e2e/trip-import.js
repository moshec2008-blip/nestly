// A trip's expenses from the family's own Excel file, in mixed currencies; importing it again adds nothing twice.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
async function a11y(p, label) { if (!axe) return;
  await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  check(v.length === 0, `axe ${label}`, v.join(' | '));
}
const RATES = { rates: { USD: 3.7, EUR: 4, GBP: 4.7 }, date: '2026-12-06', sources: ['בנק ישראל'] };
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
    console.log('==', name);
    const ctx = await b.newContext(opts);
    let sent = 0;
    await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RATES) }));
    await ctx.route('**/functions/v1/import-statement', (r) => { sent++; return r.abort(); });
    await ctx.addInitScript((FIN) => {
      if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1');
      localStorage.setItem('nestly-active-user-scope', 'preview');
      for (const s of ['home','money','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
      localStorage.removeItem('nestly-exchange-rates');
      localStorage.setItem(FIN, '[]');
    }, FIN);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:3100/trips', { waitUntil: 'networkidle' });
    await p.click('text=טיול חדש'); await p.fill('input[placeholder="למשל: חופש בצפון"]', 'רומא');
    await p.click('text=יצירת הטיול'); await p.waitForTimeout(400);

    const importFile = async () => {
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('button.s-link-row:has-text("מקובץ Excel")')]);
      await chooser.setFiles(__dirname + '/trip-expenses.xlsx');
      await p.waitForSelector('.s-sheet:has-text("הוצאות מהקובץ") .s-import-row');
      await p.waitForTimeout(500);
    };
    await importFile();
    const rows = (await p.locator('.s-sheet .s-import-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    console.log('rows:', rows.join(' | '));
    check(rows.length === 4, 'four lines, without the total line', String(rows.length));
    check(/מלון.*לינה.*120.*€.*480/.test(rows[1] || ''), 'the hotel: 120 euro, lodging, ≈ ₪480', rows[1]);
    check(/מונית.*תחבורה.*45.*\$.*167/.test(rows[2] || ''), 'the taxi: $45, transport, ≈ ₪167', rows[2]);
    check(/ארוחת ערב.*אוכל.*80.*£.*376/.test(rows[3] || ''), 'dinner: 80 pounds, food, ≈ ₪376', rows[3]);
    await a11y(p, 'trip import review');
    await p.screenshot({ path: __dirname + `/out/trip-import-${name}.png` });
    const button = await p.locator('.s-sheet button.s-primary').innerText();
    check(/4 הוצאות.*4,023/.test(button), 'the button sums 4 expenses in shekels (3,000+480+166.5+376)', button);
    await p.locator('.s-sheet button.s-primary').click(); await p.waitForTimeout(300);
    await p.locator('.s-sheet button:has-text("סיום")').click(); await p.waitForTimeout(300);
    const stored = await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)), FIN);
    const hotel = stored.find((t) => t.title === 'מלון');
    const flight = stored.find((t) => t.title === 'כרטיסי טיסה');
    check(stored.length === 4 && stored.every((t) => t.tripId && t.category === 'טיולים'), 'four expenses, all in the trip', String(stored.length));
    check(hotel && hotel.amount === 480 && hotel.foreign?.currency === 'EUR' && hotel.foreign.amount === 120 && hotel.date === '2026-12-04' && hotel.tripCategory === 'לינה', 'the hotel is stored with its euros and rate', JSON.stringify(hotel?.foreign));
    check(flight && flight.notes === 'אישי ואושרית' && flight.tripCategory === 'טיסות' && flight.date === '2026-12-03', 'the flight keeps the names and date');
    check(await p.locator('.t-hero:has-text("4,023")').isVisible(), 'the trip total is updated');

    await importFile();
    const again = (await p.locator('.s-sheet .s-import-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    check(again.every((t) => /כבר בטיול/.test(t)), 'importing the same file again: every line says it is already in the trip');
    check(/לא נבחרו/.test(await p.locator('.s-sheet button.s-primary').innerText()), 'and nothing is picked, so nothing is added twice');
    check(sent === 0, 'the file was not sent anywhere', String(sent));
    check(errs.length === 0, 'no page errors', errs.join('|'));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
