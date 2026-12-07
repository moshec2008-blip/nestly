// Chanukah trip invitation: shown once, after the welcome, never over a tour, never after Friday 11.12.2026.
// Needs a preview build on :3100 (NEXT_PUBLIC_NESTLY_PREVIEW=1).
const { chromium, devices } = require('playwright');
const URL0 = process.env.APP || 'http://localhost:3100';
const AXE = process.env.AXE_PATH;
const ok = (label, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' — ' + extra : ''));
(async () => {
  const b = await chromium.launch(); const errs = [];
  async function open(time, { returning = true } = {}) {
    const c = await b.newContext({ ...devices['iPhone 14'] }); const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.install({ time: new Date(time) });
    await p.goto(URL0 + '/', { waitUntil: 'domcontentloaded' });
    if (returning) await p.evaluate(() => { localStorage.setItem('nestly-first-run-welcome-dismissed', 'true'); for (const k of ['home', 'money', 'shopping', 'tasks', 'finance', 'trips']) localStorage.setItem('nestly-tour-' + k, 'done'); });
    await p.goto(URL0 + '/', { waitUntil: 'networkidle' }); await p.clock.runFor(1500); await p.waitForTimeout(500);
    return { c, p };
  }
  const promo = (p) => p.locator('dialog.s-chanukah[open]');

  // A returning visitor in the middle of Chanukah (Monday 7.12, noon): 3 lights + shamash.
  let { c, p } = await open('2026-12-07T12:00:00+02:00');
  ok('shown to a returning visitor', await promo(p).count() === 1);
  ok('3 lights + shamash on 7.12 at noon', await p.locator('.s-chanukah-flame').count() === 4, String(await p.locator('.s-chanukah-flame').count()));
  await p.screenshot({ path: __dirname + '/out/promo-iPhone.png' });
  if (AXE) { await p.addScriptTag({ path: AXE }); const v = await p.evaluate(async () => (await axe.run('dialog.s-chanukah', { runOnly: ['color-contrast', 'button-name', 'image-alt', 'svg-img-alt'] })).violations.map((x) => x.id)); ok('accessibility (contrast, names)', v.length === 0, v.join(',')); }
  await p.locator('dialog.s-chanukah button:has-text("לתכנון הטיול")').click(); await p.waitForURL('**/trips'); await p.waitForTimeout(400);
  ok('button goes to trip planning', p.url().endsWith('/trips') && await promo(p).count() === 0, p.url());
  await p.goto(URL0 + '/', { waitUntil: 'networkidle' }); await p.clock.runFor(1500); await p.waitForTimeout(300);
  ok('not shown again after following it', await promo(p).count() === 0);
  await c.close();

  // "לא עכשיו" closes it for good.
  ({ c, p } = await open('2026-12-08T09:00:00+02:00'));
  await p.locator('dialog.s-chanukah button:has-text("לא עכשיו")').click(); await p.waitForTimeout(300);
  ok('"not now" closes and stays on the screen', await promo(p).count() === 0 && new URL(p.url()).pathname === '/');
  await p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await p.clock.runFor(1500); await p.waitForTimeout(300);
  ok('not shown again after "not now"', await promo(p).count() === 0);
  await c.close();

  // Friday evening 11.12: all 8 lights.
  ({ c, p } = await open('2026-12-11T19:00:00+02:00'));
  ok('Friday evening: 8 lights + shamash', await p.locator('.s-chanukah-flame').count() === 9, String(await p.locator('.s-chanukah-flame').count()));
  await p.screenshot({ path: __dirname + '/out/promo-8-iPhone.png' });
  await c.close();

  // After Friday: gone.
  ({ c, p } = await open('2026-12-12T10:00:00+02:00'));
  ok('not shown after Friday 11.12', await promo(p).count() === 0);
  await c.close();

  // A first-time visitor: the welcome comes first, then the tour — never the invitation on top of them.
  ({ c, p } = await open('2026-12-07T12:00:00+02:00', { returning: false }));
  const welcome = await p.locator('dialog.s-welcome[open]').count();
  ok('first visit: welcome first, invitation not on top', welcome === 1 && await promo(p).count() === 0);
  await c.close();

  console.log('errors:', errs.join(' | ') || 'none');
  await b.close();
})();
