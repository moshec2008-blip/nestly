// Money screen order: month + budget → add/scan → summary and entries → receipts → one planning entry.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts', BUD = 'nestly:preview:beit-cohen-shor-finance-budget', TRIPS = 'nestly:preview:nestly-trips';
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
 await ctx.addInitScript(([FIN, REC, BUD]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const s of ['home', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
   const m = new Date().toISOString().slice(0, 7); const t = (id, type, amount, category, day, title) => ({ id, title: title || category, category, amount, type, date: m + '-' + day, status: 'done' });
   localStorage.setItem(FIN, JSON.stringify([t('a', 'income', 12000, 'משכורת', '01'), t('b', 'expense', 900, 'סופר', '02', 'שופרסל'), t('c', 'expense', 300, 'רכב', '03')]));
   localStorage.setItem(REC, JSON.stringify([{ id: 'r1', merchant: 'שופרסל', date: m + '-02', total: 900, items: [{ name: 'חלב', quantity: 1, price: 7 }], scannedAt: new Date().toISOString(), expenseId: 'b' }]));
   localStorage.setItem(BUD, JSON.stringify([{ id: 'monthly', amount: 5000, updatedAt: new Date().toISOString() }])); }, [FIN, REC, BUD]);
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
 const y = async (sel) => (await p.locator(sel).first().count()) ? p.locator(sel).first().evaluate((e) => e.getBoundingClientRect().top) : -1;
 // 1. how much went out
 const hero = (await p.locator('.s-hero-money').innerText()).replace(/\s+/g, ' ');
 ok(/1,200/.test(hero) && /מתוך תקציב/.test(hero) && /3,800/.test(hero), 'hero: spent, budget and what is left in one card', hero);
 const pos = { hero: await y('.s-hero-money'), actions: await y('[data-tour="money-buttons"]'), summary: await y('.s-summary'), list: await y('.s-card:has(h2:text("מה היה החודש"))'), receipts: await y('#receipts'), planning: await y('.s-planning') };
 console.log('  y:', JSON.stringify(pos));
 ok(pos.hero < pos.actions && pos.actions < pos.summary && pos.summary < pos.list && pos.list < pos.receipts && pos.receipts < pos.planning, 'order: month, actions, summary, entries, receipts, planning');
 ok(await p.locator('.s-trips-link, .s-fixed, .s-setaside, .s-budget').count() === 0, 'planning cards are not in the way before the entries');
 ok((await p.locator('[data-tour="money-buttons"]').innerText()).includes('הוספת הוצאה') && (await p.locator('[data-tour="scan"]').count()) === 1, 'primary actions: add expense and scan receipt');
 ok(await p.locator('button:has-text("הוספת הכנסה")').count() === 1 && await p.locator('button:has-text("מהגלריה או מקובץ")').count() === 1, 'secondary: add income, gallery/file');
 // 2. latest receipt
 await p.click('.s-receipts-jump'); await p.waitForTimeout(500);
 await p.click('#receipts .s-row-button'); await p.waitForTimeout(300);
 ok(await p.locator('.s-sheet:has-text("חלב")').count() === 1, 'latest receipt opens from the receipts list');
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 // 3. add an expense, and focus returns to the button that opened the sheet
 await p.focus('button:has-text("הוספת הוצאה")'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
 await p.keyboard.type('120'); await p.keyboard.press('Enter'); await p.keyboard.type('קפה'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
 ok(/קפה/.test(await p.locator('.s-card:has(h2:text("מה היה החודש"))').innerText()), 'a new expense shows in the month entries');
 ok(await p.evaluate(() => document.activeElement?.textContent?.includes('הוספת הוצאה')), 'after the sheet closes, focus is back on "הוספת הוצאה"');
 // keyboard order follows the visual order
 const tabOrder = await p.evaluate(() => { const els = [...document.querySelectorAll('main a[href], main button')].filter(e => e.offsetParent); return els.map(e => Math.round(e.getBoundingClientRect().top)).every((v, i, a) => i === 0 || v >= a[i - 1] - 2); });
 ok(tabOrder, 'keyboard order follows the visual order');
 // 4. find a trip / event budget
 ok(await p.locator('.s-planning-toggle').getAttribute('aria-expanded') === 'false', 'planning starts collapsed');
 await p.focus('.s-planning-toggle'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
 ok(await p.locator('.s-planning-toggle').getAttribute('aria-expanded') === 'true' && await p.evaluate(() => document.activeElement?.classList.contains('s-planning-toggle')), 'planning opens from the keyboard and keeps focus');
 ok(await p.locator('.s-trips-link').count() === 1, 'planning: trips');
 ok(await p.locator('text=הפרשות: מעשרות, חגים ושמחות').count() === 1, 'planning: events and set-aside');
 ok(await p.locator('text=תשלומים קבועים').count() >= 1 && await p.locator('text=הורדת דוח').count() === 1 && await p.locator('text=ייבוא תדפיס').count() >= 1, 'planning: fixed, import, export');
 ok(!errs.length, 'no page errors ' + errs.join('|'));
 await p.screenshot({ path: __dirname + '/out/money-layout.png', fullPage: true });
 await b.close(); process.exit(fail ? 1 : 0); })();
