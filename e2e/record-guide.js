// Records the 30-second "scan a receipt" guide from the real UI (peek mode, sample data) → e2e/out/guide-raw.webm
// Run against a normal build. Then: see docs/SESSION_SUMMARY.md for the ffmpeg line that makes public/guide/scan-receipt.mp4.
const { chromium, devices } = require('playwright');
const OUT = __dirname + '/out/rec';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: { width: 390, height: 844 } } });
  await ctx.addInitScript(() => {
    for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done');
    localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
    window.__cap = (text) => {
      let el = document.getElementById('__cap');
      if (!el) {
        el = document.createElement('div'); el.id = '__cap';
        el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#1f2340;color:#fbf6ea;font:700 19px/1.35 system-ui,sans-serif;padding:12px 16px;min-height:var(--s-peek-h,64px);box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;direction:rtl;transition:opacity .25s;box-shadow:0 2px 10px rgba(0,0,0,.25)';
        document.body.appendChild(el);
      }
      el.style.opacity = '0'; setTimeout(() => { el.textContent = text; el.style.opacity = '1'; }, 150);
    };
    window.__dot = (x, y) => {
      const d = document.createElement('div');
      d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(201,162,39,.55);border:3px solid #c9a227;z-index:2147483646;pointer-events:none;transition:transform .5s,opacity .5s`;
      document.body.appendChild(d);
      requestAnimationFrame(() => { d.style.transform = 'scale(1.5)'; d.style.opacity = '0'; }); setTimeout(() => d.remove(), 700);
    };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const t0 = Date.now();
  await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.locator('text=להציץ בלי להתחבר').click(); await p.waitForLoadState('networkidle'); await p.waitForSelector('.s-tabbar'); await p.waitForTimeout(1200);
  const startAt = (Date.now() - t0) / 1000;
  const cap = (t) => p.evaluate((x) => window.__cap(x), t);
  const tap = async (loc) => { const bb = await loc.boundingBox(); await p.evaluate(([x, y]) => window.__dot(x, y), [bb.x + bb.width / 2, bb.y + bb.height / 2]); await p.waitForTimeout(450); await loc.click(); };
  // 0-5s
  await cap('קניתם בסופר? סרקו את הקבלה'); await p.waitForTimeout(1500);
  await tap(p.locator('button.s-tab-add')); await p.waitForTimeout(1600);
  await tap(p.locator('.s-choice:has-text("סריקת קבלה")')); 
  // 5-14s
  await p.waitForSelector('.s-sheet .s-amount input', { timeout: 15000 }); await p.waitForTimeout(500);
  await cap('Nestly מציעה. אתם בודקים ומאשרים'); await p.waitForTimeout(3200);
  await p.locator('.s-sheet').evaluate((el) => { const s = el.querySelector('.s-sheet-body') || el; s.scrollBy({ top: 260, behavior: 'smooth' }); }); await p.waitForTimeout(2500);
  await tap(p.locator('text=אישור ושמירה').first());
  // 14-24s
  await p.waitForSelector('.s-outcomes', { timeout: 8000 }); await p.waitForTimeout(400);
  await cap('ההוצאה בכספים. המוצרים והמחירים מחכים לקנייה הבאה'); await p.waitForTimeout(3500);
  await tap(p.locator('.s-sheet a:has-text("הקבועים שלנו")').first()); await p.waitForSelector('[aria-label^="הוספת "]', { timeout: 8000 }); await p.waitForTimeout(2200);
  await tap(p.locator('[aria-label^="הוספת "]').first()); await p.waitForTimeout(2800);
  // 24-30s
  await cap('עכשיו נסו עם קבלה לדוגמה'); await p.waitForTimeout(5500);
  console.log('trim start (s):', startAt.toFixed(2), '| total (s):', ((Date.now() - t0) / 1000).toFixed(2), '| errors:', errs.length ? errs : 'none');
  const vp = await p.video().path(); await ctx.close(); await b.close();
  require('fs').copyFileSync(vp, __dirname + '/out/guide-raw.webm'); console.log('saved', vp);
})();
