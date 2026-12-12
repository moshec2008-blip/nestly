// "יתרות וחובות": three totals, accounts + one debts list, new record, partial repayment, no double counting.
const { chromium, devices } = require('playwright');
const W = 'nestly:preview:nestly-wealth', L = 'nestly:preview:nestly-loans';
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
const at = new Date().toISOString();
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
 await ctx.addInitScript(([W, L, at]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const s of ['home', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
   localStorage.setItem(W, JSON.stringify([
     { id: 'a1', kind: 'asset', title: 'עו״ש', assetType: 'bank', amount: 20000, updatedAt: at },
     { id: 'l1', kind: 'loan', title: 'משכנתא', amount: 300000, monthlyPayment: 3000, updatedAt: at },
     { id: 'd1', kind: 'debt', direction: 'owed-to-us', person: 'רונית', amount: 1000, since: '2026-11-01', payments: [], updatedAt: at },
     { id: 'd2', kind: 'debt', direction: 'owed-to-us', person: 'דוד', amount: 700, since: '2026-10-01', payments: [], updatedAt: at }]));
   localStorage.setItem(L, JSON.stringify([{ id: 'e1', kind: 'lent', person: 'דוד', topic: '', amount: 5000, date: '2026-12-01', method: 'מזומן', createdAt: at, updatedAt: at }])); }, [W, L, at]);
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 const hero = async () => (await p.locator('.w-hero').innerText()).replace(/\s+/g, ' ');
 const rowText = async (name) => (await p.locator(`.s-card:has(#bal-debts) .s-row:has-text("${name}")`).first().innerText()).replace(/\s+/g, ' ');
 // entry from the money screen: one row
 await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
 await p.click('.s-planning-toggle');
 ok(await p.locator('a[href="/loans"]').count() === 0 && await p.locator('a[href="/wealth"]').count() === 1, 'planning has one entry for balances and debts (no separate loans row)');
 const entry = (await p.locator('a[href="/wealth"]').innerText()).replace(/\s+/g, ' ');
 ok(/20,000/.test(entry) && /אנחנו חייבים/.test(entry), 'the entry shows the three amounts', entry);
 await p.click('a[href="/wealth"]'); await p.waitForTimeout(500);
 let h = await hero(); console.log('  hero:', h);
 ok(/מה יש לנו.*20,000/.test(h) && /חייבים לנו ₪?\s?6,000/.test(h.replace('₪ ', '₪')) || /חייבים לנו.*6,000/.test(h), 'owed to us counts the ledger 5,000 + Ronit 1,000, once (Dudu\'s old 700 is held back)');
 ok(/אנחנו חייבים.*300,000/.test(h), 'we owe: the mortgage');
 ok(await p.locator('#bal-accounts').count() === 1 && await p.locator('#bal-debts').count() === 1, 'two areas: accounts and savings, loans and debts');
 ok(/ייתכן שזה אותו חוב/.test(await p.locator('.w-nudge').innerText()), 'possible duplicate is flagged, not counted');
 // a new record: we lent Yaakov 2,000
 await p.click('button:has-text("+ רישום חדש")'); await p.waitForTimeout(250);
 ok((await p.locator('.s-sheet').innerText()).includes('מה קרה?') && /הלווינו/.test(await p.locator('.s-sheet').innerText()) && /לווינו/.test(await p.locator('.s-sheet').innerText()) && /נרשם החזר/.test(await p.locator('.s-sheet').innerText()), 'new record asks what happened: lent / borrowed / repayment');
 const walk = async () => { for (let i = 0; i < 9; i++) {
   if (await p.locator('.s-sheet .s-primary:text-is("שמירה")').count()) { await p.click('.s-sheet .s-primary:text-is("שמירה")'); return; }
   const next = p.locator('.s-sheet .s-primary:has-text("המשך")').first(); if (await next.count()) await next.click(); else if (await p.locator('.s-sheet .s-chip:has-text("היום")').count()) await p.click('.s-sheet .s-chip:has-text("היום")');
   await p.waitForTimeout(150); } };
 await p.click('.s-sheet .s-choice:has-text("הלווינו")'); await p.waitForTimeout(250);
 await p.click('.s-sheet .s-chip:has-text("מישהו חדש")'); await p.fill('#loan-person', 'יעקב'); await p.click('.s-sheet .s-primary:has-text("המשך")'); await p.waitForTimeout(150);
 await p.fill('#loan-amount', '2000'); await walk(); await p.waitForTimeout(400);
 h = await hero(); ok(/חייבים לנו.*8,000/.test(h), 'after lending 2,000 the owed-to-us total is 8,000', h);
 ok(/2,000/.test(await rowText('יעקב')), 'Yaakov row: 2,000');
 // partial repayment from the same screen: 500
 await p.click('.s-card:has(#bal-debts) .s-row:has-text("יעקב")'); await p.waitForTimeout(250);
 await p.click('.s-sheet .s-primary:has-text("רישום חדש עם יעקב")'); await p.waitForTimeout(250);
 await p.fill('#loan-amount', '500'); await walk(); await p.waitForTimeout(400);
 h = await hero(); ok(/חייבים לנו.*7,500/.test(h), 'partial repayment of 500 lowers the total once: 7,500', h);
 ok(/1,500/.test(await rowText('יעקב')), 'Yaakov row: 1,500 left');
 // legacy debt: repayment lowers it and keeps history
 await p.click('.s-card:has(#bal-debts) .s-row:has-text("רונית")'); await p.waitForTimeout(250);
 await p.click('.s-sheet .s-primary:has-text("רישום החזר")'); await p.waitForTimeout(250);
 await p.fill('#payment-amount', '400'); await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
 ok(/400/.test(await p.locator('.s-sheet [aria-label="היסטוריית החזרים"]').innerText()), 'history shows the repayment');
 await p.keyboard.press('Escape'); await p.waitForTimeout(500); console.log('  sheets open after Escape:', await p.locator('.s-sheet').count());
 ok(/600/.test(await rowText('רונית')) && /חייבים לנו.*7,100/.test(await hero()), 'Ronit 600 left, total 7,100');
 // bank loan repayment
 await p.click('.s-card:has(#bal-debts) .s-row:has-text("משכנתא")'); await p.waitForTimeout(250);
 await p.click('.s-sheet .s-primary:has-text("רישום החזר")'); await p.waitForTimeout(250);
 await p.fill('#loan-payment-amount', '10000'); await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
 await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 ok(/אנחנו חייבים.*290,000/.test(await hero()), 'bank loan repayment lowers what we owe: 290,000');
 // the decision on the possible duplicate
 await p.click('.w-nudge button:has-text("חוב אחר")'); await p.waitForTimeout(300);
 ok(/חייבים לנו.*7,800/.test(await hero()) && await p.locator('.w-nudge').count() === 0, 'confirming "another debt" counts Dudu\'s 700 once');
 // old route goes to the same screen
 await p.goto('http://localhost:3100/loans', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
 ok(new URL(p.url()).pathname === '/wealth', '/loans leads to the unified screen');
 // keyboard: focus returns to the button that opened the sheet
 await p.focus('button:has-text("+ רישום חדש")'); await p.keyboard.press('Enter'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
 ok(await p.evaluate(() => document.activeElement?.textContent?.includes('רישום חדש')), 'focus returns to "+ רישום חדש" after closing the sheet');
 ok(!errs.length, 'no page errors ' + errs.join('|'));
 await p.screenshot({ path: __dirname + '/out/balances.png', fullPage: true });
 await b.close(); process.exit(fail ? 1 : 0); })();
