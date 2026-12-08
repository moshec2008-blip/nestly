const { chromium, devices } = require('playwright');
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
(async () => { const b = await chromium.launch();
 for (const [label, ua, expect] of [
  ['Android WebView', 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36', true],
  ['Android Chrome', 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36', false]]) {
  const ctx = await b.newContext({ ...devices['Pixel 7'], userAgent: ua });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let oauth = false; await p.route('**/auth/v1/authorize**', r => { oauth = true; r.abort(); });
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const btn = p.locator('button:has-text("המשך עם Google")');
  if (await btn.count() === 0) { console.log('SKIP no google button for', label); await ctx.close(); continue; }
  await btn.click(); await p.waitForTimeout(800);
  const dlg = await p.locator('[role=alertdialog]').count();
  ok(dlg === (expect ? 1 : 0), `${label}: notice ${expect ? 'shown' : 'not shown'}`);
  ok(oauth === !expect, `${label}: Google OAuth ${expect ? 'not started' : 'started'}`);
  if (expect) {
    ok(/intent:\/\/.*package=com\.android\.chrome/.test(await p.locator('[role=alertdialog] a').getAttribute('href')), 'Chrome intent link');
    ok(await p.locator('button:has-text("המשך עם Google")').isEnabled(), 'sign-in button usable again');
    await p.screenshot({ path: __dirname + '/out/inapp.png' });
  }
  ok(!errs.length, label + ' no page errors ' + errs.join('|'));
  await ctx.close(); }
 await b.close(); process.exit(fail ? 1 : 0); })();
