// "נעילה עם זיהוי פנים": a virtual platform authenticator stands in for Face ID.
const { chromium, devices } = require('playwright');
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['Pixel 7'] });
 await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview');
   for (const s of ['home', 'finance', 'shopping']) localStorage.setItem('nestly-tour-' + s, 'done'); });
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
 const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
 // reached from the menu people actually use
 const openLock = async () => { await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(400); await p.click('.s-avatar'); await p.waitForTimeout(200); };
 await openLock(); await p.screenshot({ path: __dirname + '/out/lock-menu.png' });
 ok(await p.locator('.s-menu a[href="/accessibility"]').count() === 1, 'the menu links to the accessibility statement');
 await p.click('.s-menu-item:has-text("נעילה עם זיהוי פנים")'); await p.waitForTimeout(500); await p.screenshot({ path: __dirname + '/out/lock-sheet.png' });
 ok(await p.locator('#applock-title').count() === 1, 'the menu opens the lock setting');
 ok(await p.locator('button:has-text("הפעלת נעילה")').evaluate((e) => getComputedStyle(e).color) === 'rgb(255, 255, 255)', 'the button text is readable');
 await p.screenshot({ path: __dirname + '/out/lock-sheet.png' });
 ok(await p.locator('#applock').count() === 0, 'off by default: no lock screen');
 await p.click('button:has-text("הפעלת נעילה")'); await p.waitForTimeout(600);
 ok(/הנעילה פועלת/.test(await p.locator('#applock-title').locator('xpath=..').innerText()), 'lock turned on after the device check');
 // a new session (cold open): locked, the app behind hidden
 await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
 const p2 = p; await p2.evaluate(() => sessionStorage.clear());
 await p2.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p2.waitForTimeout(800);
 await p2.screenshot({ path: __dirname + '/out/lock-screen.png' });
 ok(await p2.locator('#applock').isVisible(), 'a cold open shows the lock screen');
 const hidden = await p2.evaluate(() => getComputedStyle(document.querySelector('main')).visibility); ok(hidden === 'hidden', 'the money screen is hidden behind it', hidden);
 ok(/לא הצלחנו לאמת/.test(await p2.locator('#applock').innerText()), 'a failed check says so and stays locked');
 // the check passes: opens
 await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
 await p2.click('#applock button:has-text("פתיחה")'); await p2.waitForTimeout(800);
 ok(await p2.locator('#applock').count() === 0, 'verified: the lock screen goes');
 ok(await p2.evaluate(() => getComputedStyle(document.querySelector('main')).visibility) === 'visible', 'the app is visible again');
 // switching to another tab and back quickly does not lock; the same session stays open on reload
 await p2.reload({ waitUntil: 'networkidle' }); await p2.waitForTimeout(500);
 ok(await p2.locator('#applock').count() === 0, 'a reload in the same session stays open');
 // turn off
 await openLock(); await p.click('.s-menu-item:has-text("נעילה עם זיהוי פנים")'); await p.waitForTimeout(500);
 await p.click('button:has-text("כיבוי הנעילה")'); await p.waitForTimeout(300);
 ok(await p.evaluate(() => !localStorage.getItem('nestly-applock-cred') && !document.documentElement.hasAttribute('data-applock')), 'turned off: nothing is locked any more');
 ok(errs.length === 0, 'no page errors', errs.join('|'));
 await b.close(); process.exit(fail ? 1 : 0); })();
