// A wrong currency is easy to correct: in a trip, in money, on a receipt and from a kept ticket. Also: a kept document can be corrected.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const K = (k) => 'nestly:preview:' + k;
const FIN = K('beit-cohen-shor-finance-transactions'), TRIPS = K('beit-cohen-shor-finance-trips'), TASKS = K('beit-cohen-shor-family-tasks'), REC = K('nestly-receipts');
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${!ok && extra ? ' — ' + extra : ''}`); };
const today = new Date().toISOString().slice(0, 10), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
async function run(b, scheme) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme });
  await ctx.route('**/functions/v1/exchange-rates', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { USD: 3, EUR: 4 }, date: today, sources: ['בנק ישראל'] }) }));
  const seed = {
    [FIN]: [
      { id: 'x1', title: 'טיסה לקרקוב', category: 'טיולים', amount: 100, type: 'expense', date: today, status: 'done', tripId: 't1', tripCategory: 'טיסות' },
      { id: 'x2', title: 'מלון', category: 'טיולים', amount: 700, foreign: { currency: 'USD', amount: 200, rate: 3.5 }, type: 'expense', date: today, status: 'done', tripId: 't1', tripCategory: 'לינה' },
      { id: 'x3', title: 'חנות', category: 'אחר', amount: 50, type: 'expense', date: today, status: 'done' }],
    [REC]: [{ id: 'r1', merchant: 'חנות', date: today, total: 50, items: [], scannedAt: today, expenseId: 'x3' }],
    [TASKS]: [{ id: 'k1', title: 'ישן', description: '', owner: '', category: 'טיול', priority: 'high', status: 'open', dueDate: day(19) }],
    [TRIPS]: [{ id: 't1', name: 'קרקוב', createdAt: today, docs: [{ id: 'd1', kind: 'flight', title: 'טיסה לקרקוב', bookingRef: 'ABC123', files: [], expenseId: 'x1', taskIds: ['k1'], addedAt: today, startDate: day(20), endDate: day(20),
      flights: [{ number: 'XX101', from: 'TLV', fromCity: 'תל אביב', to: 'KRK', toCity: 'קרקוב', departDate: day(20), departTime: '05:40', arriveDate: day(20), arriveTime: '08:35', fromZone: 'Asia/Jerusalem', toZone: 'Europe/Warsaw' }] }] }],
  };
  await ctx.addInitScript((seed) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview');
    for (const s of ['home','money','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const get = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);
  const tx = async (id) => (await get(FIN)).find((t) => t.id === id);
  const a11y = async (label) => { if (!axe) return; await p.waitForTimeout(350); await p.addScriptTag({ content: axe });
    const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].target.join(' '))); check(!v.length, `${scheme}: axe ${label}`, v.join(' | ')); };
  const pick = '.s-sheet .s-edit-tx .s-currency-pick', save = '.s-sheet .s-edit-tx button[type=submit]';
  await p.goto('http://localhost:3100/trips?id=t1', { waitUntil: 'networkidle' });
  // shekels → dollars
  await p.locator('.s-row-button:has-text("טיסה לקרקוב"):has-text("100")').last().click(); await p.click('.s-sheet >> text=עריכת ההוצאה');
  await p.selectOption(pick, 'USD'); await p.waitForSelector('.s-sheet .s-rate-line:has-text("300")');
  check(await p.isVisible('text=המטבע השתנה משקל לדולר'), `${scheme}: says what changed`);
  check(await p.evaluate(() => { const f = document.querySelector('.s-edit-tx .s-amount').getBoundingClientRect(); return [...document.querySelectorAll('.s-edit-tx .s-amount > *')].every(e => { const r = e.getBoundingClientRect(); return r.left >= f.left && r.right <= f.right && r.width > 60; }); }), `${scheme}: amount and currency fit side by side`);
  await a11y('edit'); await p.screenshot({ path: `${__dirname}/out/currency-fix-${scheme}.png` });
  await p.click(save); let t = await tx('x1');
  check(t.amount === 300 && t.foreign.currency === 'USD' && t.foreign.amount === 100, `${scheme}: trip expense shekels to dollars`, JSON.stringify(t));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // dollars: recorded rate stays; → euro; → shekels
  await p.click('.s-row-button:has-text("מלון")'); await p.click('.s-sheet >> text=עריכת ההוצאה');
  check(/3\.5/.test(await p.innerText('.s-sheet .s-rate-line')), `${scheme}: opens with the recorded rate`);
  await p.selectOption(pick, 'EUR'); await p.waitForSelector('.s-sheet .s-rate-line:has-text("800")'); await p.click(save);
  t = await tx('x2'); check(t.amount === 800 && t.foreign.currency === 'EUR', `${scheme}: dollars to euro`, JSON.stringify(t));
  await p.click('.s-sheet >> text=עריכת ההוצאה'); await p.selectOption(pick, 'ILS'); await p.click(save);
  t = await tx('x2'); check(t.amount === 200 && !t.foreign, `${scheme}: back to shekels`, JSON.stringify(t));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // the kept ticket: its expense and its details
  await p.click('.td-next'); await p.click('.s-sheet >> text=עריכת ההוצאה'); await p.selectOption(pick, 'EUR'); await p.waitForSelector('.s-sheet .s-rate-line:has-text("400")'); await p.click(save);
  check((await tx('x1')).amount === 400, `${scheme}: corrected from the ticket`);
  await a11y('document'); await p.screenshot({ path: `${__dirname}/out/currency-fix-doc-${scheme}.png` });
  await p.click('.s-sheet >> text=עריכת המסמך'); await p.fill('input[aria-label="שעת המראה"]', '06:40'); await p.fill('input[aria-label="שעת נחיתה"]', '09:35');
  check(await p.isVisible('text=התזכורות חושבו מחדש') && !(await p.isVisible('.s-sheet >> text=הוצאה בטיול')), `${scheme}: new hours, new reminders, no second expense`);
  await a11y('document edit'); await p.click('.s-sheet >> text=שמירת השינויים'); await p.waitForTimeout(300);
  const doc = (await get(TRIPS))[0].docs, tasks = await get(TASKS);
  check(doc.length === 1 && doc[0].flights[0].departTime === '06:40' && doc[0].expenseId === 'x1' && tasks.length === 2 && tasks.some((k) => k.time === '03:40'), `${scheme}: document corrected in place`, JSON.stringify([doc, tasks]));
  // money screen: the receipt follows its expense
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' });
  await p.locator('.s-row-button:has-text("חנות"), .s-row:has-text("חנות") button').first().click(); await p.waitForTimeout(300);
  await p.click('.s-sheet >> text=/עריכת ההוצאה|עריכת הקבלה/'); await p.selectOption('.s-sheet .s-currency-pick', 'USD'); await p.waitForSelector('.s-sheet .s-rate-line:has-text("150")'); await p.click('.s-sheet >> text=שמירת השינויים'); await p.waitForTimeout(200);
  check((await tx('x3')).amount === 150 && (await get(REC))[0].currency === 'USD', `${scheme}: expense and its receipt together`, JSON.stringify([await tx('x3'), await get(REC)]));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('.s-card:has-text("הקבלות שלנו") .s-row-button >> nth=0'); await p.click('.s-sheet >> text=עריכת הקבלה'); await p.selectOption('.s-sheet .s-currency-pick', 'ILS'); await p.click('.s-sheet >> text=שמירת השינויים'); await p.waitForTimeout(200);
  check((await tx('x3')).amount === 50 && !(await tx('x3')).foreign && !(await get(REC))[0].currency, `${scheme}: from the receipt too`);
  check(!errs.length, `${scheme}: no page errors`, errs.join('|')); await ctx.close();
}
(async () => { const b = await chromium.launch(); await Promise.all(['light', 'dark'].map((s) => run(b, s).catch((e) => check(false, s + ' stopped', String(e).slice(0, 400))))); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0); })();
