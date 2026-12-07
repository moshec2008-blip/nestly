// A photographed receipt over a slow connection, and over one that drops while saving.
// Real server, TEST account C (another test family, not encrypted); only the AI reading is
// simulated (its answer is fixed, and its wait grows with the upload size, as on a slow line).
// Measures each stage: sending + reading, saving the details, the photo upload, the family sync.
// Needs: a normal build on :3100 and E2EE_PW (test password).
const { chromium, devices } = require('playwright');
const https = require('https'), fs = require('fs');
// A stand-in server for the "reading stalls" case: it really receives the photo (so the upload
// progress is real), answers the CORS check, and then never answers. Needs TLS_DIR (cert.pem, key.pem).
let received = 0;
const STALL = process.env.TLS_DIR && https.createServer({ cert: fs.readFileSync(process.env.TLS_DIR + '/cert.pem'), key: fs.readFileSync(process.env.TLS_DIR + '/key.pem') }, (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*'); res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.end();
  req.on('data', (chunk) => (received += chunk.length)); // and never answer
}).listen(8443);
const URL0 = process.env.APP || 'http://localhost:3100';
const SB = 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co', KEY = 'sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1';
const FIN = 'beit-cohen-shor-finance-transactions', REC = 'nestly-receipts';
const PW = process.env.E2EE_PW;
const SLOW = { offline: false, latency: 400, downloadThroughput: 60 * 1024, uploadThroughput: 30 * 1024 };
const ok = (label, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' — ' + extra : ''));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], ignoreHTTPSErrors: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL0 + '/', { waitUntil: 'domcontentloaded' });
  const session = await p.evaluate(async ([SB, KEY, PW]) => {
    const r = await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'e2ee-test-c@nestly.test', password: PW }) });
    return r.json();
  }, [SB, KEY, PW]);
  await p.evaluate((s) => {
    localStorage.setItem('sb-zrbfjhhvxtbjqmcpcwyx-auth-token', JSON.stringify(s));
    localStorage.setItem('nestly-start-dismissed', '1'); localStorage.setItem('nestly-first-run-welcome-dismissed', 'true');
    for (const k of ['home', 'money', 'shopping', 'tasks', 'finance', 'trips']) localStorage.setItem('nestly-tour-' + k, 'done');
    localStorage.setItem('nestly-promo-chanukah-trips-5787', 'seen');
  }, session);
  await p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);

  // The AI reading, simulated: the wait grows with what was sent (upload at 30KB/s) + 6s reading.
  let amount = 0, scanCalls = 0, scanBytes = 0, stallRead = false, stallPhoto = false;
  await ctx.route('**/functions/v1/scan-receipt', async (r) => {
    scanCalls++; scanBytes = r.request().postData()?.length ?? 0;
    if (stallRead) return STALL ? r.continue({ url: 'https://localhost:8443/stall' }) : undefined; // never answers
    await new Promise((res) => setTimeout(res, (scanBytes / (30 * 1024)) * 1000 + 6000));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'בדיקת חיבור איטי', date: new Date().toISOString().slice(0, 10), total: amount, category: 'סופר', items: [{ name: 'לחם', quantity: 1, price: amount }] } }) });
  });
  await ctx.route('**/storage/v1/object/receipt-photos/**', (r) => (stallPhoto && r.request().method() !== 'GET' ? undefined : r.continue()));
  // Every request in the save stage, with how long it took.
  const log = [];
  p.on('requestfinished', async (req) => { const t = req.timing(); if (/storage\/v1\/object|rest\/v1\/family_state/.test(req.url())) log.push({ what: /storage/.test(req.url()) ? 'photo' : 'sync', ms: Math.round(t.responseEnd) }); });
  p.on('requestfailed', (req) => { if (/storage\/v1\/object|rest\/v1\/family_state/.test(req.url())) log.push({ what: /storage/.test(req.url()) ? 'photo' : 'sync', failed: req.failure()?.errorText }); });

  // A phone photo of a receipt (big and detailed, as the camera gives it).
  const photo = Buffer.from(await p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 4000; const g = c.getContext('2d');
    const img = g.createImageData(3000, 4000); for (let i = 0; i < img.data.length; i++) img.data[i] = (i * 2654435761) >>> 24; g.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  }), 'base64');
  const cdp = await ctx.newCDPSession(p); await cdp.send('Network.enable');
  const countOnServer = () => p.evaluate(async ([SB, KEY, token, FIN, amount]) => {
    const r = await fetch(`${SB}/rest/v1/family_state?key=eq.${FIN}&select=value`, { headers: { apikey: KEY, Authorization: 'Bearer ' + token } });
    const rows = await r.json(); return (rows[0]?.value ?? []).filter((t) => t.amount === amount).length;
  }, [SB, KEY, session.access_token, FIN, amount]);
  const countOnDevice = () => p.evaluate(([key, amount]) => Object.keys(localStorage).filter((k) => k.endsWith(key)).reduce((n, k) => n + JSON.parse(localStorage.getItem(k) || '[]').filter((t) => t.amount === amount).length, 0), [FIN, amount]);

  async function scan(label, { dropWhileSaving = false } = {}) {
    amount = Math.round(100 + Math.random() * 800) + 0.5; log.length = 0;
    await cdp.send('Network.emulateNetworkConditions', SLOW);
    await p.setInputFiles('input[capture]', { name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: photo });
    await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
    const t0 = Date.now(); await p.click('text=סיימתי — לקרוא את הקבלה');
    const read = await p.waitForSelector('text=אישור ושמירה', { timeout: 120_000 }).then(() => 'review').catch(async () => 'error: ' + (await p.locator('.s-sheet [role=alert]').innerText().catch(() => '?')));
    const tRead = Date.now() - t0;
    console.log(`[${label}] send+read: ${Math.round(tRead / 1000)}s → ${read} (sent ${Math.round(scanBytes / 1024)}KB)`);
    if (read !== 'review') return;
    if (dropWhileSaving) {
      // The line drops as soon as the photo starts uploading.
      p.once('request', async (req) => { if (/storage\/v1\/object/.test(req.url())) await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); });
    }
    const t1 = Date.now(); await p.click('text=אישור ושמירה');
    const end = await p.waitForSelector('.s-outcomes, .s-sheet [role=alert]', { timeout: 180_000 }).then(() => 'answer').catch(() => 'still waiting after 3 minutes');
    const tSave = Date.now() - t1;
    const sheet = (await p.locator('.s-sheet').innerText().catch(() => '')).replace(/\s+/g, ' ');
    console.log(`[${label}] save: ${Math.round(tSave / 1000)}s → ${end} | requests: ${JSON.stringify(log)}`);
    console.log(`[${label}] screen says: ${sheet.slice(0, 260)}`);
    return { tSave, sheet };
  }

  const slow = await scan('slow line');
  ok('slow line: the scan reaches review and saving answers within 40s', slow && slow.tSave < 40_000, slow && `${Math.round(slow.tSave / 1000)}s`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  const drop = await scan('drops while saving', { dropWhileSaving: true });
  ok('drop while saving: an answer within 40s that says what was saved', drop && drop.tSave < 40_000 && /נשמר/.test(drop.sheet), drop && `${Math.round(drop.tSave / 1000)}s`);
  ok('drop while saving: the expense is on the device once', (await countOnDevice()) === 1);
  // Back online: the family copy catches up, still one expense; the photo can be sent again.
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const retry = p.locator('.s-sheet button:has-text("לנסות להעלות את הצילום שוב")');
  if (await retry.count()) { await retry.click(); await p.waitForTimeout(4000); }
  console.log('after reconnect, sheet:', (await p.locator('.s-sheet').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200));
  await p.waitForTimeout(6000);
  ok('back online: one expense on the server, not two', (await countOnServer()) === 1, `server ${await countOnServer()}, device ${await countOnDevice()}`);

  // A stalled line (weak signal: requests hang with no error), first while reading, then while
  // the photo uploads. The answer must come in reasonable time, say what was saved, and "try again"
  // must reuse the same photo without a second expense.
  await p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  await cdp.send('Network.emulateNetworkConditions', SLOW);
  amount = Math.round(100 + Math.random() * 800) + 0.5; stallRead = true;
  await p.setInputFiles('input[capture]', { name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: photo });
  await p.waitForSelector('text=סיימתי — לקרוא את הקבלה');
  let t0 = Date.now(); await p.click('text=סיימתי — לקרוא את הקבלה');
  const stalledRead = await p.waitForSelector('.s-sheet [role=alert]', { timeout: 150_000 }).then(() => p.locator('.s-sheet [role=alert]').innerText()).catch(() => 'no answer');
  const tStallRead = Date.now() - t0;
  console.log(`[stalled while reading] ${Math.round(tStallRead / 1000)}s → ${stalledRead}`);
  console.log(`  the stand-in server received ${Math.round(received / 1024)}KB of the photo`);
  ok('stalled while reading: the photo arrived, then an answer within 75s that says it was sent', tStallRead < 75_000 && /הצילום נשלח/.test(stalledRead), `${Math.round(tStallRead / 1000)}s`);
  stallRead = false; const callsBefore = scanCalls;
  await p.click('.s-sheet button:has-text("לנסות שוב")'); await p.waitForSelector('text=אישור ושמירה', { timeout: 90_000 });
  ok('try again reuses the same photo (one new reading)', scanCalls - callsBefore === 1);
  stallPhoto = true; t0 = Date.now(); await p.click('text=אישור ושמירה');
  const stalledSave = await p.waitForSelector('.s-outcomes', { timeout: 150_000 }).then(() => 'answer').catch(() => 'still waiting');
  const tStallSave = Date.now() - t0; const saveSheet = (await p.locator('.s-sheet').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log(`[stalled while the photo uploads] ${Math.round(tStallSave / 1000)}s → ${stalledSave} | ${saveSheet.slice(0, 240)}`);
  ok('stalled photo upload: "saved" within 45s, and it says the photo is not up yet', stalledSave === 'answer' && tStallSave < 45_000 && /הצילום/.test(saveSheet), `${Math.round(tStallSave / 1000)}s`);
  stallPhoto = false;
  const again = p.locator('.s-sheet button:has-text("לנסות להעלות את הצילום שוב")');
  if (await again.count()) await again.click();
  const sent = await p.waitForFunction(() => /עם הצילום המקורי/.test(document.querySelector('.s-sheet')?.innerText ?? ''), null, { timeout: 60_000 }).then(() => true).catch(() => false);
  ok('photo sent again after the line recovered', sent);
  await p.waitForTimeout(4000);
  ok('stalled scan: one expense on the device and on the server', (await countOnDevice()) === 1 && (await countOnServer()) === 1, `device ${await countOnDevice()}, server ${await countOnServer()}`);
  console.log('scan calls:', scanCalls, '| errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close(); if (STALL) STALL.close();
})();
