// Navigation round: scan first in the central "+", scan + "pick from regulars" in shopping, trips link under the money actions.
const { chromium, devices } = require('playwright');
const axeSrc = (() => { try { return require('fs').readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  let reads = 0;
  await ctx.route('**/functions/v1/scan-receipt', (r) => { reads++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'שופרסל דיל', date: '2026-12-03', total: 214.6, category: 'סופר', items: [{ name: 'חלב', quantity: 2, price: 6.9 }, { name: 'לחם', quantity: 1, price: 9.5 }] } }) }); });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1');
    localStorage.setItem('nestly-active-user-scope', 'preview');
    for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const pick = async () => { // the camera input is what opens: a photo of the receipt goes in
    await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(500);
    await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
    await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  };
  const a11y = async (label) => { if (!axeSrc) return; await p.addScriptTag({ content: axeSrc });
    const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map((x) => x.id + ' x' + x.nodes.length));
    check(v.length === 0, `axe ${label}`, v.join(' | ')); };

  // 1. The central "+": scan first.
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  await p.click('button.s-tab-add'); await p.waitForSelector('.s-choice-grid');
  const choices = (await p.locator('.s-choice-label').allInnerTexts()).map((t) => t.trim());
  check(choices[0] === 'סריקת קבלה' && choices.length === 6, 'the "+" lists the scan first', choices.join(' / '));
  check(/הקבועים שלנו/.test(await p.locator('.s-choice').first().innerText()), 'and says in a few words it also updates the regulars');
  await p.waitForTimeout(500); await a11y('the + sheet');
  await p.screenshot({ path: __dirname + '/out/nav-plus.png' });
  await p.locator('.s-choice').first().click(); await p.waitForTimeout(400);
  check(await p.locator('input[capture]').count() > 0 && await p.locator('.s-sheet:has-text("מה להוסיף?")').count() === 0, 'it closes the "+" sheet and starts the scan');
  await pick();
  const outcomes = (await p.locator('.s-outcomes li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  check(outcomes.length === 3 && /הוצאה של/.test(outcomes[1]) && /מוצרים/.test(outcomes[2]), 'it shows what was saved: receipt, expense, products', outcomes[2]);
  const link = p.locator('.s-sheet a:has-text("ב״הקבועים שלנו״")');
  check(await link.count() === 1, 'with a direct link to the saved products', await link.first().innerText());
  await link.click(); await p.waitForURL('**/shopping**'); await p.waitForTimeout(600);
  check(await p.locator('.s-chip[aria-checked="true"]:has-text("הקבועים שלנו")').count() === 1, 'the link lands on "our regulars"');
  check(await p.locator('text=חלב').count() > 0 && await p.locator('text=לחם').count() > 0, 'the saved products are there');

  // 2. Shopping: direct scan + "pick from regulars", and the saved screen switches the view in place.
  await p.click('.s-chip:has-text("הרשימה")'); await p.waitForTimeout(300);
  const entries = (await p.locator('.s-shop-entries').innerText()).replace(/\s+/g, ' ');
  check(/סריקת קבלת סופר/.test(entries) && /בחרו מהקבועים/.test(entries), 'shopping: "scan a supermarket receipt" and "pick from regulars" side by side', entries);
  await p.screenshot({ path: __dirname + '/out/nav-shopping.png' });
  await p.click('.s-shop-entries button:has-text("בחרו מהקבועים")'); await p.waitForTimeout(300);
  check(await p.locator('.s-chip[aria-checked="true"]:has-text("הקבועים שלנו")').count() === 1, '"pick from regulars" opens them');
  await p.click('.s-chip:has-text("הרשימה")'); await p.waitForTimeout(300);
  await p.click('.s-shop-entries button:has-text("סריקת קבלת סופר")'); await p.waitForTimeout(300);
  await pick();
  await p.locator('.s-sheet a:has-text("ב״הקבועים שלנו״")').click(); await p.waitForTimeout(500);
  check(new URL(p.url()).pathname === '/shopping' && await p.locator('.s-chip[aria-checked="true"]:has-text("הקבועים שלנו")').count() === 1, 'from the saved screen: switches to regulars in place (same page)');
  check(reads === 2, 'two scans read, no more', String(reads));

  // 3. Money: main actions, then the month summary, then the single planning entry (trips inside it).
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  await p.click('.s-planning-toggle'); await p.waitForTimeout(200);
  const order = await p.evaluate(() => {
    const y = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
    return { expense: y('[data-tour="money-buttons"]'), trips: y('.s-trips-link'), summary: y('.s-summary'), budget: y('.s-budget, [class*="budget"]') };
  });
  check(order.expense < order.summary && order.summary < order.trips, 'money: actions, then the month summary, then planning (with the trips link)', JSON.stringify(order));
  check((await p.locator('.s-trips-link').innerText()).trim().startsWith('טיולים · תקציב והוצאות'), 'and is named "טיולים · תקציב והוצאות"');
  await p.screenshot({ path: __dirname + '/out/nav-money.png' });
  check(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
