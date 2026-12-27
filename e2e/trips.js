const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
const T = '2026-12-03';
async function a11y(p, label) { if (!axe) return;
  await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean');
}
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
    console.log('==', name);
    const ctx = await b.newContext(opts);
    await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'מסעדת הגליל', date: T, total: 85, category: 'אחר', items: [] } }) }));
    await ctx.addInitScript(([FIN, T]) => {
      if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1');
      localStorage.setItem('nestly-active-user-scope', 'preview');
      for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
      localStorage.setItem(FIN, JSON.stringify([
        { id: 'inc', title: 'משכורת', category: 'משכורת', amount: 12000, type: 'income', date: '2026-12-01', status: 'done' },
        { id: 'st', title: 'אל על', category: 'אחר', amount: 1200, type: 'expense', date: '2026-12-01', status: 'done', source: 'statement' },
        { id: 'sup', title: 'רמי לוי', category: 'סופר', amount: 800, type: 'expense', date: '2026-12-02', status: 'done' }]));
    }, [FIN, T]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
    const vh = p.viewportSize().height;
    const fold = await p.evaluate((vh) => [...document.querySelectorAll('main h2, main .h-money, main button')].filter(e => { const r = e.getBoundingClientRect(); return r.height && r.bottom <= vh; }).map(e => (e.innerText || '').split('\n')[0].trim()).filter(Boolean).slice(0, 12).join(' / '), vh);
    console.log('home above fold:', fold);
    await p.screenshot({ path: __dirname + `/out/home-${name}.png` });
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
    const bars = await p.evaluate(() => [...document.querySelectorAll('.s-summary [style*="width"]')].map(e => e.style.width).join(','));
    console.log('summary bar widths:', bars);
    await a11y(p, '/finance');
    await p.click('a.s-trips-link'); await p.waitForURL('**/trips');
    await p.click('text=טיול חדש');
    await p.fill('input[placeholder="למשל: חופש בצפון"]', 'חופש בצפון');
    await p.locator('.s-field:has-text("תקציב לטיול") input').fill('3000');
    await p.click('text=יצירת הטיול'); await p.waitForTimeout(400);
    await p.click('text=הוצאה בטיול');
    await p.fill('input[aria-label="סכום"]', '300');
    await p.locator('.s-sheet button:has-text("לינה")').click();
    await p.click('text=הוספה לטיול'); await p.waitForTimeout(300);
    await p.setInputFiles('.t-hero ~ .s-row-2 input[capture], input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
    await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=אישור ושמירה');
    await p.locator('.s-sheet button:has-text("אוכל")').click().catch(() => {});
    await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
    console.log('scan saved:', (await p.locator('.s-outcomes li').nth(1).innerText()));
    await p.locator('.s-sheet button.s-text-button:has-text("סגירה")').click(); await p.waitForTimeout(300);
    await p.click('text=שיוך הוצאה או קבלה שכבר נרשמה');
    const opts2 = await p.locator('.s-import-check').allInnerTexts();
    console.log('assign candidates:', opts2.map(t => t.replace(/\s+/g, ' ')).join(' | '));
    await p.locator('.s-import-check:has-text("אל על") input').check();
    await p.click('button:has-text("שיוך לטיול")'); await p.waitForTimeout(400);
    console.log('trip hero:', (await p.locator('.t-hero').innerText()).replace(/\s+/g, ' '));
    await a11y(p, '/trips detail');
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400);
    await p.screenshot({ path: __dirname + `/out/trip-${name}.png`, fullPage: true });
    const tx = await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).filter(t => t.type === 'expense').map(t => `${t.title}:${t.amount}:${t.category}:${t.tripId ? 'trip/' + t.tripCategory : '-'}`), FIN);
    console.log('expenses stored:', tx.join(' | '));
    await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
    console.log('month card:', (await p.locator('.s-summary').first().innerText()).replace(/\s+/g, ' ').slice(0, 160));
    await p.locator('button.s-row-button:has-text("אל על")').first().click(); await p.waitForTimeout(300);
    console.log('tx sheet trip line:', await p.locator('.s-sheet a:has-text("בטיול")').innerText());
    console.log('errors:', errs.join('|') || 'none');
    await ctx.close();
  }
  await b.close();
})();
