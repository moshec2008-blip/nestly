// "צילום מחדש" after a failed scan: cancelling the picker or choosing an unreadable file keeps the previous photo
// (for "לנסות שוב" and filling by hand); the photo is replaced only once the new one is chosen and read in.
// And an older attempt that ends late never wipes the progress note of a newer one. Phone view, preview build.
const { chromium, devices } = require('playwright');
const OK = { ok: true, analysis: { isReceipt: true, merchant: 'שופרסל', date: new Date().toISOString().slice(0, 10), total: 187.4, category: 'סופר', items: [{ name: 'לחם', quantity: 2, price: 9.5 }] } };
let fails = 0;
const check = (ok, label, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14'] });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview');
    for (const s of ['home', 'money', 'shopping', 'tasks', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
  });
  let mode = 'busy'; const bodies = [];
  await ctx.route('**/functions/v1/scan-receipt', async (r) => {
    bodies.push(r.request().postData()?.length ?? 0);
    if (mode === 'busy') return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'busy', message: 'שירות קריאת הקבלות עמוס כרגע. נסו שוב.' }) });
    if (mode === 'hold') { await new Promise((res) => setTimeout(res, 20_000)); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK) }).catch(() => {}); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK) });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  const first = __dirname + '/sample-receipt.png';
  const retryShown = async () => (await p.locator('.s-sheet button:has-text("לנסות שוב")').count()) === 1 && (await p.locator('.s-sheet button:has-text("למלא בעצמי")').count()) === 1;

  // 1) a failed scan
  await p.click('[data-tour="scan"]'); await p.setInputFiles('input[capture]', first); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
  await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('.s-sheet button:has-text("לנסות שוב")', { timeout: 10000 });
  const firstSize = bodies[0];
  check(await retryShown(), 'failed scan: "try again" and "fill by hand" shown');

  // 2) "צילום מחדש" then the picker is cancelled: nothing is lost
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('.s-sheet button:has-text("צילום מחדש")')]);
  check(Boolean(chooser), 'צילום מחדש opens the camera picker');
  await p.waitForTimeout(600); // the picker is dismissed without choosing anything
  check(await retryShown(), 'picker cancelled: the previous photo is still available (retry + by hand)');
  check((await p.locator('.s-sheet >> text=הצילום נשמר').count()) === 1, 'the screen still says the photo is kept');
  mode = 'ok'; await p.click('.s-sheet button:has-text("לנסות שוב")'); await p.waitForSelector('text=מה זיהינו בקבלה', { timeout: 10000 });
  check(bodies.length === 2 && bodies[1] === firstSize, 'retry after the cancelled picker sends the SAME photo', `${bodies.join(' / ')}`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  if (await p.locator('.s-sheet').count()) { await p.goBack().catch(() => {}); await p.waitForTimeout(400); }

  // 3) a new photo that cannot be opened: old one still kept
  mode = 'busy'; await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  await p.click('[data-tour="scan"]'); await p.setInputFiles('input[capture]', first); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה'); await p.click('text=סיימתי — לקרוא את הקבלה');
  await p.waitForSelector('.s-sheet button:has-text("לנסות שוב")', { timeout: 10000 });
  const [c2] = await Promise.all([p.waitForEvent('filechooser'), p.click('.s-sheet button:has-text("צילום מחדש")')]);
  await c2.setFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not an image') }); await p.waitForTimeout(1200);
  check((await p.locator('.s-sheet >> text=לא הצלחנו לפתוח את התמונה').count()) === 1, 'unreadable new photo: says so');
  check(await retryShown(), 'unreadable new photo: the previous photo is still there to retry / fill by hand');
  const before = bodies.length; mode = 'ok'; await p.click('.s-sheet button:has-text("לנסות שוב")'); await p.waitForSelector('text=מה זיהינו בקבלה', { timeout: 10000 });
  check(bodies[before] === firstSize, 'retry sends the original photo, not the broken one', `${bodies[before]} vs ${firstSize}`);
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);

  // 4) a valid new photo replaces the old one (only after it was read in)
  mode = 'busy'; await p.click('[data-tour="scan"]'); await p.setInputFiles('input[capture]', first); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה'); await p.click('text=סיימתי — לקרוא את הקבלה');
  await p.waitForSelector('.s-sheet button:has-text("לנסות שוב")', { timeout: 10000 });
  const bigPng = require('fs').readFileSync(__dirname + '/sample-receipt.png');
  const [c3] = await Promise.all([p.waitForEvent('filechooser'), p.click('.s-sheet button:has-text("צילום מחדש")')]);
  await c3.setFiles({ name: 'new.jpg', mimeType: 'image/jpeg', buffer: await (async () => { const pg = await ctx.newPage(); const d = await pg.evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 900); g.fillStyle = '#000'; for (let i = 0; i < 40; i++) g.fillRect(40, 20 + i * 20, 200 + (i * 37) % 300, 8); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }); await pg.close(); return Buffer.from(d, 'base64'); })() });
  await p.waitForSelector('.s-sheet >> text=צילמת חלק אחד', { timeout: 8000 });
  check(true, 'valid new photo: the sheet moves on to the new photo (one part)');
  mode = 'ok'; const pre = bodies.length; await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=מה זיהינו בקבלה', { timeout: 10000 });
  check(bodies[pre] !== firstSize, 'and it is the NEW photo that is read', `${bodies[pre]} vs ${firstSize}`);
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);

  // 5) an older attempt that ends late must not wipe the note of a newer one
  mode = 'hold'; await p.click('[data-tour="scan"]'); await p.setInputFiles('input[capture]', first); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה'); await p.click('text=סיימתי — לקרוא את הקבלה');
  await p.waitForSelector('.s-sheet .s-scan-wait', { timeout: 5000 }); await p.waitForTimeout(500);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); // closing makes attempt 1 stale
  if (await p.locator('.s-sheet').count()) { await p.goBack().catch(() => {}); await p.waitForTimeout(400); }
  await p.click('[data-tour="scan"]'); await p.setInputFiles('input[capture]', first); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה'); await p.click('text=סיימתי — לקרוא את הקבלה');
  await p.waitForSelector('.s-sheet .s-scan-wait', { timeout: 5000 });
  await p.waitForSelector('.s-sheet >> text=זה לוקח יותר מהרגיל', { timeout: 20000 });
  check(true, 'second attempt shows its own "taking longer" note after 12s');
  await p.waitForTimeout(1500);
  check((await p.locator('.s-sheet >> text=זה לוקח יותר מהרגיל').count()) === 1, 'the note stays (the first, cancelled attempt did not reset it)');
  check(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
