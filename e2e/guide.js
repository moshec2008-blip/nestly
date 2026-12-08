// The 30-second guide: link in the demo bar and in the menu, loads only when opened, closes back to its opener,
// and "try with a sample receipt" opens the sample scan (in the demo directly; from a signed-in-like tab via the demo).
// Normal build.
const { chromium, devices } = require('playwright');
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  const videoReqs = []; ctx.on('request', (r) => { if (/scan-receipt(-poster)?\.(mp4|jpg)/.test(r.url())) videoReqs.push(r.url().split('/').pop()); });
  await ctx.addInitScript(() => { for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.locator('text=להציץ בלי להתחבר').click(); await p.waitForSelector('.s-tabbar'); await p.waitForTimeout(800);
  check(videoReqs.length === 0, 'video not requested before opening');
  const link = p.locator('.s-peek-guide');
  check(await link.count() === 1, 'demo bar has the guide link', await link.innerText());
  await link.focus(); await link.click(); await p.waitForSelector('.s-guide-video'); await p.waitForTimeout(800);
  check(videoReqs.every((u) => u.endsWith('.jpg')) && videoReqs.length > 0, 'opening loads only the title card, not the video file', videoReqs.join(','));
  check(await p.locator('.s-guide-play').isVisible() && await p.locator('.s-guide >> text=בלי קול').count() === 1, 'a big play button and "no sound" note are shown');
  await p.screenshot({ path: __dirname + '/out/guide-card.png' });
  await p.click('.s-guide-play'); await p.waitForTimeout(800);
  check(videoReqs.some((u) => u.endsWith('.mp4')), 'the video file loads on play', videoReqs.join(','));
  check(await p.locator('.s-guide-play').count() === 0, 'play button gone while playing');
  const ok = await p.evaluate(async () => { const v = document.querySelector('.s-guide-video'); for (let i = 0; i < 30 && v.readyState < 1; i++) await new Promise(r => setTimeout(r, 200)); return { dur: Math.round(v.duration), w: v.videoWidth }; });
  check(ok.dur >= 20 && ok.dur <= 30, 'video loads, ~30s', JSON.stringify(ok));
  check(await p.locator('.s-guide >> text=נסו עם קבלה לדוגמה').isVisible(), 'try button under the video');
  await p.screenshot({ path: __dirname + '/out/guide-sheet.png' });
  await p.click('.s-sheet >> text=סגירה'); await p.waitForTimeout(500);
  check(await p.locator('.s-guide-video').count() === 0, 'closed');
  check(await p.evaluate(() => document.activeElement?.className.includes('s-peek-guide')), 'focus back on the opener');
  // try in the demo → sample scan
  await link.click(); await p.waitForSelector('.s-guide-video');
  await p.click('.s-guide >> text=נסו עם קבלה לדוגמה');
  await p.waitForSelector('.s-sheet .s-amount input', { timeout: 8000 }).catch(() => {});
  check(await p.locator('.s-sheet .s-amount input').count() === 1, 'demo: try opens the sample receipt for review', await p.locator('.s-sheet .s-amount input').inputValue().catch(() => ''));
  check(await p.locator('.s-guide-video').count() === 0, 'player is gone');
  const sent = []; p.on('request', (r) => { if (/supabase\.co\/(rest|functions)/.test(r.url())) sent.push(r.url()); });
  await p.waitForTimeout(500); check(sent.length === 0, 'nothing sent to the server');
  // menu entry for a signed-in-like tab: leave the demo, fake a real scope, open from the menu, try → demo + sample receipt
  const q = await ctx.newPage(); const errs2 = []; q.on('pageerror', (e) => errs2.push(e.message));
  await q.addInitScript(() => { if (localStorage.getItem('s2')) return; localStorage.setItem('s2', '1'); localStorage.setItem('nestly-active-user-scope', 'family-real'); });
  await q.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await q.waitForTimeout(600);
  const hasGate = await q.locator('text=להציץ בלי להתחבר').count();
  console.log('second tab shows sign-in gate (no real session available here):', hasGate > 0);
  if (hasGate) {
    // What the guide's try button does for a signed-in user: sets the flag, then the demo opens by itself on the sample receipt.
    await q.evaluate(() => sessionStorage.setItem('nestly-guide-try', '1'));
    await q.locator('text=להציץ בלי להתחבר').click(); await q.waitForSelector('.s-tabbar');
    await q.waitForSelector('.s-sheet .s-amount input', { timeout: 8000 }).catch(() => {});
    check(await q.locator('.s-sheet .s-amount input').count() === 1, 'via the demo: the sample receipt opens by itself', await q.locator('.s-sheet .s-amount input').inputValue().catch(() => ''));
    check(await q.evaluate(() => sessionStorage.getItem('nestly-guide-try')) === null, 'one-shot flag consumed');
    await q.keyboard.press('Escape'); await q.waitForTimeout(600);
    await q.click('button[aria-label*="תפריט"]'); await q.waitForTimeout(300);
    check(await q.locator('.s-menu-group:has-text("עזרה והדרכה")').count() === 1, 'menu has the help group');
    await q.click('.s-menu-item:has-text("איך זה עובד")'); await q.waitForSelector('.s-guide-video');
    await q.screenshot({ path: __dirname + '/out/guide-menu.png' });
  }
  // the video file fails to load: a short message, and "try with a sample receipt" still works
  await ctx.route('**/guide/scan-receipt.mp4', (r) => r.abort());
  const f = await ctx.newPage(); const errs3 = []; f.on('pageerror', (e) => errs3.push(e.message));
  await f.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await f.waitForTimeout(500);
  await f.locator('text=להציץ בלי להתחבר').click(); await f.waitForSelector('.s-tabbar'); await f.waitForTimeout(600);
  await f.locator('.s-peek-guide').click(); await f.waitForSelector('.s-guide-video');
  check(await f.locator('.s-guide [role=alert]').count() === 0, 'no error message before trying to play');
  await f.click('.s-guide-play'); await f.waitForSelector('.s-guide [role=alert]', { timeout: 8000 }).catch(() => {});
  check(await f.locator('.s-guide [role=alert]').count() === 1, 'video failed to load: a short message is shown', await f.locator('.s-guide [role=alert]').innerText().catch(() => ''));
  check(await f.locator('.s-guide-play').isVisible(), 'the play button is still there (can try again)');
  check(await f.locator('.s-guide >> text=נסו עם קבלה לדוגמה').isEnabled(), 'the sample-receipt button stays available');
  await f.screenshot({ path: __dirname + '/out/guide-failed.png' });
  await f.click('.s-guide >> text=נסו עם קבלה לדוגמה'); await f.waitForSelector('.s-sheet .s-amount input', { timeout: 8000 }).catch(() => {});
  check(await f.locator('.s-sheet .s-amount input').count() === 1, 'and it opens the sample receipt even though the video failed');
  check(errs3.length === 0, 'no page errors (failure case)', errs3.join('|'));
  check(errs.length + errs2.length === 0, 'no page errors', [...errs, ...errs2].join('|'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
