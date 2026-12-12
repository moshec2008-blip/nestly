// Trip expense: the name picks the type, quantity × price, details; editing an expense in a trip and in money.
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
const stored = (p) => p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)), FIN);
async function fromFiles(p, where) {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator('button.s-link-row:has-text("מהגלריה או מקובץ")').first().click()]);
  const camera = await chooser.element().getAttribute('capture');
  await chooser.setFiles(__dirname + '/sample-receipt.png');
  const ok = await p.locator('text=סיימתי — לקרוא את הקבלה').waitFor({ timeout: 5000 }).then(() => true, () => false);
  check(camera === null && ok, `${where}: "from gallery or file" opens files, not the camera, and the photo is in`, `capture=${camera}`);
  await p.locator('.s-sheet button[aria-label="סגירה"], .s-sheet .s-sheet-close').first().click().catch(() => {});
  await p.keyboard.press('Escape').catch(() => {});
  await p.waitForTimeout(300);
}
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
    console.log('==', name);
    const ctx = await b.newContext(opts);
    await ctx.addInitScript((FIN) => {
      if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1');
      localStorage.setItem('nestly-active-user-scope', 'preview');
      for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
      localStorage.setItem(FIN, JSON.stringify([
        { id: 'sup', title: 'רמי לוי', category: 'סופר', amount: 800, type: 'expense', date: '2026-12-02', status: 'done' }]));
    }, FIN);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/trips', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    await p.click('text=טיול חדש');
    await p.fill('input[placeholder="למשל: חופש בצפון"]', 'רומא');
    await p.click('text=יצירת הטיול'); await p.waitForTimeout(400);

    // 1. The name decides the type until it's picked by hand.
    await p.click('text=הוצאה בטיול');
    const sheet = p.locator('.s-sheet:has(button:has-text("הוספה לטיול"))');
    const pressed = () => sheet.locator('.s-chip[aria-checked="true"]').first().innerText();
    check((await pressed()).trim() === 'אוכל', 'with no name, the type starts at food', await pressed());
    await sheet.locator('input[aria-label="על מה"]').fill('טיסה');
    check((await pressed()).trim() === 'טיסות', 'typing "טיסה" moves the type to flights', await pressed());

    // 2. Two tickets: price per ticket × 2, with whom it's for.
    await sheet.locator('input[aria-label="סכום"]').fill('1500');
    await sheet.locator('button[aria-label="עוד אחד"]').click();
    const total = (await sheet.locator('.s-count-total').innerText()).replace(/\s+/g, ' ');
    check(/3,000/.test(total), 'the total shows 2 × 1500 = 3000', total);
    await sheet.locator('input[aria-label="פירוט"]').fill('אישי ואושרית');
    await a11y(p, 'trip expense form');
    await p.screenshot({ path: __dirname + `/out/edit-trip-form-${name}.png` });
    await sheet.locator('button:has-text("הוספה לטיול")').click(); await p.waitForTimeout(400);
    let flight = (await stored(p)).find((t) => t.tripId);
    check(flight && flight.title === 'טיסה ×2' && flight.amount === 3000 && flight.tripCategory === 'טיסות' && flight.notes === 'אישי ואושרית',
      'one flight expense: "טיסה ×2", 3000, flights, with the names', JSON.stringify(flight && { t: flight.title, a: flight.amount, c: flight.tripCategory, n: flight.notes }));

    // 3. Edit it from the trip list.
    await p.locator('button.s-row-button:has-text("טיסה ×2")').click(); await p.waitForTimeout(300);
    check(await p.locator('.s-sheet .s-detail:has-text("אישי ואושרית")').isVisible(), 'the details show the names');
    await p.click('.s-sheet button:has-text("עריכת ההוצאה")');
    await p.locator('.s-edit-tx input[aria-label="סכום"]').fill('3200');
    await p.locator('.s-edit-tx input[aria-label="על מה"]').fill('טיסה לרומא ×2');
    await a11y(p, 'edit form in a trip');
    await p.click('.s-edit-tx button:has-text("שמירת השינויים")'); await p.waitForTimeout(300);
    flight = (await stored(p)).find((t) => t.tripId);
    check(flight.amount === 3200 && flight.title === 'טיסה לרומא ×2' && flight.tripCategory === 'טיסות', 'trip edit saved', `${flight.title} ${flight.amount}`);
    check(await p.locator('.s-sheet .s-detail:has-text("3,200")').isVisible(), 'the open sheet shows the new amount');
    await p.locator('.s-sheet button:has-text("סיום")').click(); await p.waitForTimeout(300);
    check(await p.locator('.t-hero:has-text("3,200")').isVisible(), 'the trip total follows the edit');

    // 4. Edit an expense in money.
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    await p.locator('button.s-row-button:has-text("רמי לוי")').first().click(); await p.waitForTimeout(300);
    await p.click('.s-sheet button:has-text("עריכת ההוצאה")');
    await p.locator('.s-edit-tx input[aria-label="סכום"]').fill('850.5');
    await p.locator('.s-edit-tx input[aria-label="תאריך"]').fill('2026-12-03');
    await p.click('.s-edit-tx button:has-text("שמירת השינויים")'); await p.waitForTimeout(300);
    const sup = (await stored(p)).find((t) => t.id === 'sup');
    check(sup.amount === 850.5 && sup.date === '2026-12-03' && sup.category === 'סופר', 'money edit saved', `${sup.amount} ${sup.date}`);
    await p.screenshot({ path: __dirname + `/out/edit-money-${name}.png` });
    await p.locator('.s-sheet button:has-text("סיום")').click(); await p.waitForTimeout(300);
    check(await p.locator('button.s-row-button:has-text("רמי לוי"):has-text("850.50")').first().isVisible(), 'the money list shows the new amount');
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    await fromFiles(p, 'money');
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    // 5. The trip as a separate account: listed in money, not counted in the month.
    const monthText = async () => (await p.locator('.s-summary').first().innerText()).replace(/\s+/g, ' ');
    const before = await monthText();
    check(/4,051/.test(before), 'by default the trip counts in the month (851 + 3,200)', before.slice(0, 120));
    await p.goto('http://localhost:3100/trips', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    await p.locator('button:has-text("רומא")').first().click(); await p.waitForTimeout(300);
    await p.locator('.t-hero button:has-text("עריכה")').click(); await p.waitForTimeout(300);
    await p.locator('.s-sheet .s-chip:has-text("לא, חשבון נפרד")').click(); await p.waitForTimeout(500);
    await a11y(p, 'trip form with the month question');
    await p.screenshot({ path: __dirname + `/out/trip-apart-${name}.png` });
    await p.locator('.s-sheet button:has-text("שמירה")').click(); await p.waitForTimeout(400);
    check(await p.locator('.t-hero:has-text("חשבון נפרד")').isVisible(), 'the trip says it is a separate account');
    flight = (await stored(p)).find((t) => t.tripId);
    check(flight.outsideMonth === true, 'the expense already in the trip is marked apart');
    await p.click('text=הוצאה בטיול');
    await p.locator('.s-sheet input[aria-label="סכום"]').fill('200');
    await p.locator('.s-sheet input[aria-label="על מה"]').fill('מסעדה');
    await p.click('.s-sheet button:has-text("הוספה לטיול")'); await p.waitForTimeout(300);
    const meal = (await stored(p)).find((t) => t.title === 'מסעדה');
    check(meal && meal.outsideMonth === true && meal.tripCategory === 'אוכל', 'a new trip expense is apart too');
    check(await p.locator('.t-hero:has-text("3,400")').isVisible(), 'the trip still sums all its expenses (3,400)');
    await fromFiles(p, 'trip');
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    const after = await monthText();
    check(/851/.test(after) && !/4,051|4,251/.test(after), 'the month counts only the supermarket now', after.slice(0, 120));
    check(await p.locator('button.s-row-button:has-text("טיסה לרומא"):has-text("לא נספר בחודש")').first().isVisible(), 'the money list still shows the flight, marked "not counted"');
    check(errs.length === 0, 'no page errors', errs.join('|'));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
