// Outage behaviour: a server error (503) and no network, with and without a saved copy; then recovery.
// A small proxy in front of the running app lets the test switch the "server" to 503 and back.
const http = require('http');
const { chromium, devices } = require('playwright');
let mode = 'ok';
const proxy = http.createServer((req, res) => {
  if (req.url.startsWith('/__mode/')) { mode = req.url.split('/')[2]; res.end(mode); return; }
  const wantsHtml = (req.headers.accept || '').includes('text/html');
  if (mode === '503' && wantsHtml && !req.url.startsWith('/_next')) { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<h1>Service Unavailable</h1>'); return; }
  const up = http.request({ host: 'localhost', port: 3100, path: req.url, method: req.method, headers: { ...req.headers, host: 'localhost:3100' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(up);
});
let fail = 0; const ok = (c, m, d) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : (d || '')); if (!c) fail++; };
(async () => { await new Promise(r => proxy.listen(3200, r)); const B = 'http://localhost:3200';
 const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
 await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview'); for (const s of ['home', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); });
 const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
 await p.goto(B + '/finance', { waitUntil: 'networkidle' });
 await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800);
 ok(await p.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'service worker is controlling the page');
 // 503 with a saved copy
 await fetch(B + '/__mode/503'); const r1 = await p.goto(B + '/finance', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200);
 ok(await p.locator('.s-hero-money').count() === 1, '503 + saved copy: the saved page is shown, not the server error', 'status ' + (r1 && r1.status()));
 ok(await p.locator('[data-stale-banner]').count() === 1 && /ייתכן שהוא לא מעודכן/.test(await p.locator('[data-stale-banner]').innerText()), '503 + saved copy: a clear "may be out of date" notice with "נסו שוב"');
 // 503 without a saved copy: a friendly page
 const r2 = await p.goto(B + '/tasks', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(500);
 ok(/הייתה תקלה זמנית/.test(await p.locator('body').innerText()) && await p.locator('button:has-text("נסו שוב")').count() === 1, '503 + nothing saved: a friendly page with "נסו שוב"', await p.locator('body').innerText());
 ok(!/Service Unavailable/.test(await p.locator('body').innerText()), 'the raw server error is not shown');
 // recovery: the button brings the real page back
 await fetch(B + '/__mode/ok'); await p.click('button:has-text("נסו שוב")'); await p.waitForLoadState('networkidle'); await p.waitForTimeout(600);
 ok(new URL(p.url()).pathname === '/tasks' && !/הייתה תקלה זמנית/.test(await p.locator('body').innerText()), 'recovery: "נסו שוב" loads the real page once the server is back');
 await p.goto(B + '/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
 ok(await p.locator('[data-stale-banner]').count() === 0, 'after recovery the notice is gone');
 // no network at all
 await ctx.setOffline(true); await p.goto(B + '/finance', { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(1000);
 ok(await p.locator('.s-hero-money').count() === 1, 'no network + saved copy: the saved page opens');
 await p.goto(B + '/shopping', { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(600);
 ok(/בלי חיבור/.test(await p.locator('body').innerText()), 'no network + nothing saved: the offline page');
 await ctx.setOffline(false);
 // sign-in is never answered from the cache
 await fetch(B + '/__mode/503'); const r3 = await p.goto(B + '/login', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(300);
 ok(r3 && r3.status() === 503 && /Service Unavailable/.test(await p.locator('body').innerText()), '/login is not served from the cache (sign-in rules stay as they were)');
 ok(!errs.length, 'no page errors ' + errs.join('|'));
 await fetch(B + '/__mode/ok'); await b.close(); proxy.close(); process.exit(fail ? 1 : 0); })();
