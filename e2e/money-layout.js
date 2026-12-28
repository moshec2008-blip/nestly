// Money screen: the drawer (month, amount, daily actions) → entries → categories → recent entries → receipts → planning and its folded details.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts', BUD = 'nestly:preview:beit-cohen-shor-finance-budget', TRIPS = 'nestly:preview:beit-cohen-shor-finance-trips';
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
const seed = (many, withReceipt, withTrip) => ([FIN, REC, BUD, TRIPS, many, withReceipt, withTrip]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const s of ['home', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
  const m = new Date().toISOString().slice(0, 7); const day = (n) => String(1 + (n % 10)).padStart(2, '0');
  const list = [{ id: 'in', title: 'משכורת', category: 'משכורת', amount: 12000, type: 'income', date: m + '-01', status: 'done' }];
  const cats = ['סופר', 'רכב', 'בריאות', 'ילדים'];
  for (let i = 0; i < (many ? 60 : 3); i++) list.push({ id: 'x' + i, title: i === 0 ? 'שופרסל' : cats[i % 4] + ' ' + i, category: cats[i % 4], amount: 50 + i, type: 'expense', date: m + '-' + day(i), status: 'done' });
  localStorage.setItem(FIN, JSON.stringify(list));
  if (withReceipt) localStorage.setItem(REC, JSON.stringify([{ id: 'r1', merchant: 'שופרסל', date: m + '-02', total: 900, items: [{ name: 'חלב', quantity: 1, price: 7 }], scannedAt: new Date().toISOString(), expenseId: 'x0' }]));
  localStorage.setItem(BUD, JSON.stringify([{ id: 'monthly', amount: 5000, updatedAt: new Date().toISOString() }]));
  if (withTrip) localStorage.setItem(TRIPS, JSON.stringify([{ id: 'trip1', name: 'אילת בחנוכה', createdAt: new Date().toISOString() }])); };
const open = async (b, many, receipt, trip) => { const ctx = await b.newContext({ ...devices['iPhone 14'] }); await ctx.addInitScript(seed(many, receipt, trip), [FIN, REC, BUD, TRIPS, many, receipt, trip]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500); return { p, errs }; };
const top = async (p, sel) => (await p.locator(sel).count()) ? p.locator(sel).first().evaluate((e) => e.getBoundingClientRect().top) : -1;
(async () => { const b = await chromium.launch();
 // ── a busy month, with a receipt and an active trip
 let { p, errs } = await open(b, true, true, true);
 const hero = (await p.locator('.s-hero-money').innerText()).replace(/\s+/g, ' ');
 ok(/יצא|נשאר/.test(hero) && /בתקציב|מעל תקציב/.test(hero), '1. how much went out: the hero card with the budget line', hero);
 const pos = { hero: await top(p, '.s-hero-money'), actions: await top(p, '[data-tour="money-buttons"]'), entries: await top(p, '.s-entries'), summary: await top(p, '.s-summary'), tx: await top(p, '#transactions'), receipts: await top(p, '#receipts'), planning: await top(p, '.s-planning') };
 console.log('  y:', JSON.stringify(pos));
 const sorted = Object.values(pos).every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1]));
 ok(sorted, 'order: the drawer, actions, entries, categories, recent entries, receipts, planning');
 ok(pos.entries < 560 && pos.summary < 700, 'the entries and the categories are on the first screen', JSON.stringify(pos));
 const names = (await p.locator('.s-entries a').allInnerTexts()).map(t => t.replace(/[\s\d]+$/, ''));
 ok(names.join('|') === 'קבלות|תכנון|טיולים|יתרות וחובות', 'four visible entries by name', names.join('|'));
 ok(await p.locator('.s-entries a').evaluateAll(els => els.every(e => e.scrollWidth <= e.clientWidth + 1)), 'entry names are not clipped');
 ok(await p.locator('.s-plan-chip').evaluateAll(els => els.every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth && e.getBoundingClientRect().left >= 0)), 'planning names are not clipped');
 ok((await p.locator('.s-planning .s-list').first().innerText()).replace(/\s+/g, ' ').includes('תקציב חודשי') && (await p.locator('.s-planning .s-list').first().innerText()).includes('תקציב לאירוע') && (await p.locator('.s-planning .s-list').first().innerText()).includes('תשלומים קבועים'), 'planning names: monthly budget, fixed payments, event budget');
 ok(await p.locator('a.s-active-trip').getAttribute('href') === '/trips?id=trip1' && /אילת בחנוכה/.test(await p.locator('a.s-active-trip').innerText()), 'active trip shortcut by name, straight to the trip');
 ok(await p.locator('a.s-trips-link').getAttribute('href') === '/trips', 'the permanent "טיולים" entry is there too');
 // busy month: 5 recent, then all
 const rowsOf = () => p.locator('#transactions .s-row-button').count();
 ok(await rowsOf() === 5, 'busy month: only the 5 latest entries first', String(await rowsOf()));
 await p.click('#transactions button:has-text("לכל התנועות")'); await p.waitForTimeout(300);
 ok(await rowsOf() === 61, 'all of the month after "לכל התנועות" (61)', String(await rowsOf()));
 await p.click('#transactions button[aria-expanded="true"]'); await p.waitForTimeout(200);
 ok(await rowsOf() === 5, 'and back to the latest five');
 ok(await p.locator('#transactions .s-tools-row').innerText().then(t => /ייבוא תדפיס/.test(t) && /הורדת דוח/.test(t)), 'import and export sit by the entries, as secondary actions');
 // 2. open the latest receipt through the entry
 await p.click('.s-entry-receipts'); await p.waitForTimeout(500);
 await p.click('#receipts .s-row-button'); await p.waitForTimeout(300);
 ok(await p.locator('.s-sheet:has-text("חלב")').count() === 1, '2. latest receipt opens from the receipts entry');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 // 3. add an expense, by keyboard, focus returns
 await p.focus('button:has-text("הוספת הוצאה")'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
 await p.keyboard.type('120'); await p.keyboard.press('Enter'); await p.keyboard.type('קפה'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
 ok(/קפה/.test(await p.locator('#transactions').innerText()), '3. a new expense shows first in the recent entries');
 ok(await p.evaluate(() => document.activeElement?.textContent?.includes('הוספת הוצאה')), 'focus is back on "הוספת הוצאה"');
 // 4. the event budget: straight to the simcha form
 await p.focus('.s-plan-chip:has-text("תקציב לאירוע")'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
 ok(await p.locator('.s-sheet:has-text("מה השמחה?")').count() === 1, '4. event budget opens the simcha form directly');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 ok(await p.evaluate(() => document.activeElement?.textContent?.includes('תקציב לאירוע')), 'closing returns focus to the "תקציב לאירוע" button');
 await p.click('.s-plan-chip:has-text("תקציב חודשי")'); await p.waitForTimeout(400);
 ok(await p.locator('.s-sheet:has-text("כמה אתם רוצים להוציא")').count() === 1, 'monthly budget opens its form');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 await p.click('.s-plan-chip:has-text("תשלומים קבועים")'); await p.waitForTimeout(400);
 ok(await p.locator('.s-sheet:has-text("תשלום קבוע")').count() === 1, 'fixed payments (none yet) opens the add form');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 await p.click('.s-plan-chip:has-text("מעשרות והפרשות")'); await p.waitForTimeout(400);
 ok(await p.locator('.s-sheet:has-text("מה להפריש")').count() === 1, 'maaser and set-aside opens its chooser');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 // keyboard order follows the visual order
 ok(await p.evaluate(() => { const els = [...document.querySelectorAll('main a[href], main button')].filter(e => e.offsetParent); const t = els.map(e => e.getBoundingClientRect().top + scrollY); return t.every((v, i) => i === 0 || v >= t[i - 1] - 2); }), 'keyboard order follows the visual order');
 ok(await p.locator('.s-entries a').evaluateAll(els => els.every(e => e.getBoundingClientRect().height >= 44)), 'entries are at least 44px tall (touch targets)');
 ok(!errs.length, 'no page errors ' + errs.join('|'));
 await p.screenshot({ path: __dirname + '/out/money-layout.png', fullPage: true }); await p.context().close();
 // ── a quiet account: no receipts, no trip, few entries
 ({ p, errs } = await open(b, false, false, false));
 ok(await p.locator('.s-entry-receipts').count() === 1 && /0/.test(await p.locator('.s-entry-receipts').innerText()), 'no receipts yet: the "קבלות" entry is still there');
 ok(await p.locator('a.s-active-trip').count() === 0 && await p.locator('a.s-trips-link').count() === 1, 'no active trip: no shortcut, the "טיולים" entry stays');
 ok(await p.locator('#transactions button:has-text("לכל התנועות")').count() === 0, 'a few entries: no "לכל התנועות" button needed');
 await p.click('.s-entry-receipts'); await p.waitForTimeout(400);
 ok(await p.locator('#receipts').getByText('עוד לא נסרקו קבלות').count() === 1, 'the receipts entry leads to a clear empty state');
 // 5. balances entry
 await p.click('.s-entry-balances'); await p.waitForTimeout(600);
 ok(new URL(p.url()).pathname === '/wealth', 'the "יתרות וחובות" entry opens the unified screen');
 ok(!errs.length, 'quiet account: no page errors ' + errs.join('|'));
 await b.close(); process.exit(fail ? 1 : 0); })();
