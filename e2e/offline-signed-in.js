// Signed in, the hourly token ran out, no network: the app opens from the device (not the sign-in page), keeps an expense
// written offline, never erases the copy, and sends it once the network is back. Normal build on :3100, E2EE_PW (test account).
const { chromium, devices } = require('playwright');
const SB = 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co', KEY = 'sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1', AUTH = 'sb-zrbfjhhvxtbjqmcpcwyx-auth-token';
let fails = 0; const check = (ok, l, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${l}${ok ? '' : ' — ' + x}`); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3100/', { waitUntil: 'domcontentloaded' });
  const s = await (await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'e2ee-test-c@nestly.test', password: process.env.E2EE_PW }) })).json();
  await p.evaluate(([AUTH, s]) => { localStorage.setItem(AUTH, JSON.stringify(s)); localStorage.setItem('nestly-start-dismissed', '1'); for (const k of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + k, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); }, [AUTH, s]);
  const add = async (n, t) => { await p.click('.s-big-out'); await p.fill('#quick-amount', String(n)); await p.fill('#quick-money-title', t); await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(500); };
  const copies = () => p.evaluate(() => Object.keys(localStorage).filter((k) => /family-.*finance-transactions$/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).map((t) => t.title)).flat());
  const server = async (title) => { const t = await p.evaluate((AUTH) => JSON.parse(localStorage.getItem(AUTH)).access_token, AUTH);
    return (await (await fetch(SB + '/rest/v1/family_state?select=value&key=eq.beit-cohen-shor-finance-transactions', { headers: { apikey: KEY, Authorization: 'Bearer ' + t } })).json()).some((r) => JSON.stringify(r.value).includes(title)); };
  const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await p.waitForTimeout(500); } return false; };
  const tag = 'בדיקה' + Date.now().toString().slice(-6);
  await p.goto('http://localhost:3100/finance'); await p.waitForSelector('.s-big-out', { timeout: 20000 }); await add(11, tag + 'א');
  check(await until(() => server(tag + 'א'), 12000), 'online: saved to the family');
  const expire = () => p.evaluate((AUTH) => { const s = JSON.parse(localStorage.getItem(AUTH)); s.expires_at = 1000; localStorage.setItem(AUTH, JSON.stringify(s)); }, AUTH);
  // 1. No network at all, token expired
  await expire(); await ctx.route(SB + '/**', (r) => r.abort());
  const t0 = Date.now(); await p.goto('http://localhost:3100/finance');
  check(await p.waitForSelector('.s-big-out', { timeout: 15000 }).then(() => true, () => false), 'no network: the app opens, not the sign-in page', (await p.innerText('body')).slice(0, 200)); console.log('  opened after', Date.now() - t0, 'ms');
  check((await copies()).includes(tag + 'א'), 'the family copy is still there'); await add(12, tag + 'ב');
  // 2. Data answers but the sign-in cannot be renewed (the server then sees a stranger)
  await ctx.unroute(SB + '/**'); await ctx.route(SB + '/auth/v1/**', (r) => r.abort());
  await p.goto('http://localhost:3100/finance'); await p.waitForSelector('.s-big-out', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(9000);
  const kept = await copies(); check(kept.includes(tag + 'א') && kept.includes(tag + 'ב'), 'sign-in not renewed: nothing erased or rolled back', JSON.stringify(kept.slice(0, 5)));
  // 3. Back online, same screen
  await ctx.unroute(SB + '/auth/v1/**'); await p.evaluate(() => window.dispatchEvent(new Event('online')));
  check(await until(() => server(tag + 'ב'), 60000), 'network back: the offline expense reached the family');
  // 4. A refused sign-in (revoked) still leads to the sign-in page
  await expire(); await p.evaluate((AUTH) => { const s = JSON.parse(localStorage.getItem(AUTH)); s.refresh_token = 'revoked-token'; localStorage.setItem(AUTH, JSON.stringify(s)); }, AUTH);
  await p.goto('http://localhost:3100/finance'); check(await p.waitForSelector('text=המשך עם Google', { timeout: 15000 }).then(() => true, () => false), 'revoked sign-in: sign-in page');
  // 5. Sign-in page without network
  await ctx.setOffline(true); await p.waitForTimeout(400);
  check(await p.isVisible('text=המשך עם Google') && await p.isVisible('text=אין חיבור לאינטרנט'), 'sign-in page offline: button stays, reason shown'); await p.screenshot({ path: __dirname + '/out/offline-signin.png' });
  check(!errs.length, 'no page errors', errs.join('|')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
