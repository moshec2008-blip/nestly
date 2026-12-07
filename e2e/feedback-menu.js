// One entry "הצעות ושיפורים" in the menu (the old separate "הצעות שהתקבלו" entry is gone); the sheet says the report is private.
// (The admin button inside the sheet needs a real admin session: checked by hand / types only.) Preview build.
const { chromium, devices } = require('playwright');
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
  await ctx.addInitScript(() => { for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.click('button[aria-label*="תפריט"]'); await p.waitForTimeout(300);
  check(await p.locator('.s-menu-item:has-text("הצעות ושיפורים")').count() === 1, 'one suggestions entry');
  check(await p.locator('.s-menu-item:has-text("הצעות שהתקבלו")').count() === 0, 'no separate inbox entry');
  check(await p.locator('.s-menu-item:has-text("איך זה עובד")').count() === 1 && await p.locator('.s-menu-group:has-text("עזרה והדרכה")').count() === 1, 'help group with the guide');
  await p.click('.s-menu-item:has-text("הצעות ושיפורים")'); await p.waitForTimeout(500);
  check(await p.locator('.s-sheet:has-text("דיווח פרטי לצוות")').count() === 1, 'private report wording in the sheet');
  check(await p.locator('.s-sheet:has-text("ניהול ההודעות שהתקבלו")').count() === 0, 'no admin button for a regular user');
  await p.screenshot({ path: __dirname + '/out/feedback-merged.png' });
  check(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
