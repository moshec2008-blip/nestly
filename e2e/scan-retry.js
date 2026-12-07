// Scan failures: a big photo, a busy AI service, a dropped connection, a slow one, and closing mid-read.
// The photo is kept for "לנסות שוב", a late answer never reopens the sheet, and nothing is saved twice.
const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
const OK = { ok: true, analysis: { isReceipt: true, merchant: 'שופרסל', date: new Date().toISOString().slice(0, 10), total: 187.4, category: 'סופר', items: [{ name: 'לחם', quantity: 2, price: 15 }] } };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1'); localStorage.setItem('nestly-active-user-scope', 'preview');
    for (const s of ['home', 'money', 'shopping', 'tasks', 'finance']) localStorage.setItem('nestly-tour-' + s, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
  });
  let mode = 'ok', bodies = [], calls = 0;
  await ctx.route('**/functions/v1/scan-receipt', async (r) => {
    calls++; bodies.push(r.request().postData()?.length ?? 0);
    if (mode === 'busy') return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'busy', message: 'שירות קריאת הקבלות עמוס כרגע. נסו שוב בעוד דקה.' }) });
    if (mode === 'quota') return r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'quota', message: 'הקריאה האוטומטית הגיעה למכסה היומית שלה. אפשר למלא את הפרטים בעצמכם עכשיו, והיא תחזור לפעול מחר.' }) });
    if (mode === 'drop') { await ctx.setOffline(true); return r.abort('internetdisconnected'); }
    if (mode === 'slow') await new Promise((res) => setTimeout(res, 14_000));
    if (mode === 'late') await new Promise((res) => setTimeout(res, 3_000));
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OK) });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' });
  // A big phone photo (4000x3000, noisy so it does not compress to nothing).
  const big = Buffer.from(await p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d');
    const img = g.createImageData(4000, 3000); for (let i = 0; i < img.data.length; i++) img.data[i] = (i * 2654435761) >>> 24; g.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  }), 'base64');
  const expenses = () => p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN) || '[]').filter((t) => t.amount === 187.4).length, FIN);
  const t0 = Date.now();
  await p.setInputFiles('input[capture]', { name: 'big.jpg', mimeType: 'image/jpeg', buffer: big });
  await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
  console.log('big photo', Math.round(big.length / 1024) + 'KB, prepared in', Date.now() - t0, 'ms');

  mode = 'busy'; await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('.s-sheet [role=alert]');
  console.log('busy:', await p.locator('.s-sheet [role=alert]').innerText(), '|', await p.locator('.s-sheet .s-hint').first().innerText());
  console.log('upload size', Math.round(bodies[0] / 1024) + 'KB', '| saved so far:', await expenses());
  mode = 'ok'; await p.click('.s-sheet button:has-text("לנסות שוב")'); await p.waitForSelector('text=אישור ושמירה');
  console.log('retry with same photo → review; calls:', calls, '| same upload:', bodies[1] === bodies[0], '| saved so far:', await expenses());
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // The day's AI quota is used up: say so plainly and offer the same form, empty, with the photo kept.
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
  mode = 'quota'; const before = calls; await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('.s-sheet [role=alert]');
  console.log('quota:', await p.locator('.s-sheet [role=alert]').innerText(), '| asked once:', calls - before === 1);
  await p.click('.s-sheet button:has-text("למלא בעצמי, בלי AI")'); await p.waitForSelector('text=אישור ושמירה');
  console.log('  fill by hand → review form, amount empty:', (await p.locator('#scan-amount').inputValue()) === '');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  for (const [m, label] of [['drop', 'connection dropped'], ['slow', 'slow'], ['late', 'closed while reading']]) {
    await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
    mode = m; await p.click('text=סיימתי — לקרוא את הקבלה');
    if (m === 'drop') {
      await p.waitForSelector('.s-sheet [role=alert]');
      console.log(label + ':', await p.locator('.s-sheet [role=alert]').innerText());
      await ctx.setOffline(false); mode = 'ok';
      await p.click('.s-sheet button:has-text("לנסות שוב")'); await p.waitForSelector('text=אישור ושמירה');
      console.log('  back online, retry → review');
    } else if (m === 'slow') {
      await p.waitForSelector('text=זה לוקח יותר מהרגיל', { timeout: 15_000 });
      console.log(label + ': hint shown'); await p.waitForSelector('text=אישור ושמירה', { timeout: 20_000 }); console.log('  then review');
    } else {
      await p.waitForSelector('text=קוראים את הקבלה'); await p.keyboard.press('Escape'); await p.waitForTimeout(4_000);
      console.log(label + ': sheet reopened by late answer:', await p.locator('.s-sheet').count() > 0);
    }
    if (await p.locator('.s-sheet').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  }
  // Save once after all that: exactly one expense and one receipt.
  await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
  mode = 'ok'; await p.click('text=סיימתי — לקרוא את הקבלה'); await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  console.log('after one save: expenses', await expenses(), '| receipts', await p.evaluate((REC) => JSON.parse(localStorage.getItem(REC) || '[]').length, REC));
  // "לראות את הקבלה" on this screen: the receipt sheet replaces the scan sheet and stays; Back closes it here.
  await p.click('.s-sheet >> text=לראות את הקבלה'); await p.waitForTimeout(1200);
  console.log('receipt sheet stays open:', await p.locator('.s-sheet h2').allInnerTexts());
  await p.goBack(); await p.waitForTimeout(600);
  console.log('Back: sheet closed:', await p.locator('.s-sheet').count() === 0, '| still on', new URL(p.url()).pathname);
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close();
})();
