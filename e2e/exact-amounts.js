// Details show the exact amount (₪24.50, foreign too); summaries stay rounded. Entry links move keyboard focus to the heading.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
 await ctx.addInitScript(([FIN, REC]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const s of ['home', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
   const m = new Date().toISOString().slice(0, 7);
   localStorage.setItem(FIN, JSON.stringify([
     { id: 'a', title: 'מאפייה', category: 'סופר', amount: 24.5, type: 'expense', date: m + '-02', status: 'done' },
     { id: 'b', title: 'מלון', category: 'אחר', amount: 36.5, type: 'expense', date: m + '-03', status: 'done', foreign: { currency: 'USD', amount: 10, rate: 3.65 } },
     { id: 'c', title: 'שכר', category: 'משכורת', amount: 1000, type: 'income', date: m + '-01', status: 'done' }]));
   localStorage.setItem(REC, JSON.stringify([{ id: 'r1', merchant: 'מאפייה', date: m + '-02', total: 24.5, items: [{ name: 'לחם', quantity: 1, price: 24.5 }], scannedAt: new Date().toISOString(), expenseId: 'a' }])); }, [FIN, REC]);
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
 const text = async (sel) => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ');
 // the monthly card is rounded, the list and the details are exact
 ok(/61(?!\.)/.test(await text('.s-hero-money')) || /יצא\s*₪\s*61/.test(await text('.s-hero-money')), 'month card stays rounded (61)', await text('.s-hero-money'));
 ok(/24\.50/.test(await text('#transactions')), 'the entry in the list shows ₪24.50', await text('#transactions'));
 await p.click('#transactions .s-row-button:has-text("מאפייה")'); await p.waitForTimeout(300);
 ok(/24\.50/.test(await text('.s-sheet')), 'expense details: ₪24.50', await text('.s-sheet'));
 await p.click('.s-sheet button:has-text("פתיחת הקבלה")'); await p.waitForTimeout(400);
 const receipt = await text('.s-sheet');
 ok(/סה״כ ₪?\s?24\.50/.test(receipt.replace('₪ ', '₪')) || /24\.50/.test(receipt), 'receipt details: total ₪24.50', receipt);
 ok((receipt.match(/24\.50/g) || []).length >= 2, 'receipt details: the item price and the recorded expense are exact too', receipt);
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 await p.click('#transactions .s-row-button:has-text("מלון")'); await p.waitForTimeout(300);
 const fx = await text('.s-sheet');
 ok(/36\.50/.test(fx) && /10[\s\u200f\u200e]*\$/.test(fx), 'foreign currency expense: ₪36.50 and the original $10', fx);
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 // keyboard: the entries move focus with the scroll
 await p.focus('.s-entry-transactions'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
 ok(await p.evaluate(() => document.activeElement?.id === 'transactions-title'), '"תנועות" moves keyboard focus to its heading');
 await p.focus('.s-entry-receipts'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
 ok(await p.evaluate(() => document.activeElement?.id === 'receipts-title'), '"קבלות" moves keyboard focus to its heading');
 ok(await p.evaluate(() => { const r = document.getElementById('receipts-title').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }), 'and the heading is in view');
 ok(!errs.length, 'no page errors ' + errs.join('|'));
 await b.close(); process.exit(fail ? 1 : 0); })();
