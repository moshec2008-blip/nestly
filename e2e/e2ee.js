// End-to-end encryption, live against the real server with TEST accounts and sample data only.
// Devices: A1 (owner, first device), A2 (owner, second device), B (family member), C (another family),
// A3 (owner, a new device restored with the recovery code).
// Needs: a normal build on :3100, E2EE_PW (test password), and the test families from the docs.
const { chromium, devices } = require('playwright');
const URL0 = process.env.APP || 'http://localhost:3100';
const SB = 'https://zrbfjhhvxtbjqmcpcwyx.supabase.co', KEY = 'sb_publishable_W9N-ei8C_WGGv-AQkmNPzw_K0XhUEX1';
const FAM = '898514ca-2db0-45fa-82ea-fec5417da124', OTHER = 'a2d1d95c-3f2f-4fe9-989a-77617714a737';
const FIN = 'beit-cohen-shor-finance-transactions';
const PW = process.env.E2EE_PW;
const ok = (label, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' — ' + extra : ''));

(async () => {
  const b = await chromium.launch();
  const errs = [];
  async function device(email, name, phone = true) {
    const ctx = await b.newContext(phone ? { ...devices['iPhone 14'] } : { viewport: { width: 1200, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    p.on('dialog', (d) => d.accept());
    await p.goto(URL0 + '/', { waitUntil: 'domcontentloaded' });
    const session = await p.evaluate(async ([SB, KEY, email, PW]) => {
      const r = await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
      return r.json();
    }, [SB, KEY, email, PW]);
    await p.evaluate((s) => {
      localStorage.setItem('sb-zrbfjhhvxtbjqmcpcwyx-auth-token', JSON.stringify(s));
      localStorage.setItem('nestly-start-dismissed', '1');
      for (const k of ['home', 'money', 'shopping', 'tasks', 'finance', 'trips']) localStorage.setItem('nestly-tour-' + k, 'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    }, session);
    await p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
    return { ctx, p, token: session.access_token, name };
  }
  // REST as that user (what the server lets this account see).
  const rest = (d, path, init = {}) => d.p.evaluate(async ([SB, KEY, token, path, init]) => {
    const r = await fetch(SB + path, { ...init, headers: { apikey: KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(init.headers || {}) } });
    const text = await r.text(); try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
  }, [SB, KEY, d.token, path, init]);
  const openSheet = async (d) => {
    if (await d.p.locator('.s-sheet:has-text("הצפנה מקצה לקצה")').count()) return;
    await d.p.click('.s-avatar'); await d.p.click('.s-menu >> text=הצפנה'); await d.p.waitForSelector('.s-sheet:has-text("הצפנה מקצה לקצה")');
  };
  const waitText = async (d, text, timeout = 40000) => {
    try { await d.p.waitForSelector(`.s-sheet >> text=${text}`, { timeout }); }
    catch (e) { console.log(`[${d.name}] waiting for "${text}" — sheet says:`, (await d.p.locator('.s-sheet').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400)); throw e; }
  };
  const closeSheet = async (d) => { await d.p.keyboard.press('Escape'); await d.p.waitForTimeout(400); };
  const sees = (d, text) => d.p.locator(`text=${text}`).count().then((n) => n > 0);
  const addExpense = async (d, amount, title) => {
    await d.p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await d.p.waitForTimeout(1500);
    await d.p.click('.s-big-out'); await d.p.keyboard.type(String(amount)); await d.p.keyboard.press('Enter'); await d.p.keyboard.type(title);
    await d.p.click('.s-sheet button[type=submit]'); await d.p.waitForTimeout(3000);
  };
  const reload = async (d) => { await d.p.goto(URL0 + '/finance', { waitUntil: 'networkidle' }); await d.p.waitForTimeout(3000); };

  // ---- before: readable sample data + a sample receipt photo -------------------------------------
  const A1 = await device('e2ee-test-a@nestly.test', 'A1');
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
  const photoPath = `${FAM}/r-sample-1.jpg`;
  await A1.p.evaluate(async ([SB, KEY, token, path, b64]) => {
    // Leftovers of an earlier run (the photo store is not reset by the SQL).
    await fetch(`${SB}/storage/v1/object/receipt-photos`, { method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path, path + '.enc'] }) });
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await fetch(`${SB}/storage/v1/object/receipt-photos/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: bytes });
  }, [SB, KEY, A1.token, photoPath, jpeg.toString('base64')]);
  await rest(A1, '/rest/v1/family_state?on_conflict=family_id,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ family_id: FAM, key: 'nestly-receipts', value: [{ id: 'r-sample', merchant: 'קבלה לדוגמה', total: 111.5, date: '2026-12-01', expenseId: 't-1', items: [], photos: [photoPath], createdAt: '2026-12-01T10:00:00Z' }] }) });
  await reload(A1);
  ok('A1 sees sample data before encryption', await sees(A1, 'מכולת לדוגמה'));

  // ---- 1. set up on A1 ------------------------------------------------------------------------------
  await openSheet(A1);
  await A1.p.click('.s-sheet >> text=להפעיל הצפנה');
  await A1.p.waitForSelector('.s-e2ee-code', { timeout: 20000 });
  const code = (await A1.p.locator('.s-e2ee-code').innerText()).trim();
  ok('recovery code shown once', /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/.test(code));
  await A1.p.fill('.s-sheet input', code.slice(-4));
  await A1.p.click('.s-sheet >> text=שמרתי — להמשיך');
  await waitText(A1, 'נשמר עותק מוצפן');
  ok('encrypted copy made', true, (await A1.p.locator('.s-sheet [role=status]').last().innerText()).slice(0, 60));

  // ---- 2. second device of the owner: ask, approve, compare codes --------------------------------
  const A2 = await device('e2ee-test-a@nestly.test', 'A2', false);
  // While moving, the readable copy still syncs, so A2 already sees the data; it still needs the key.
  await openSheet(A2);
  await A2.p.click('.s-sheet >> text=לבקש אישור ממכשיר אחר'); await A2.p.waitForSelector('.s-sheet >> text=המכשיר ממתין לאישור');
  await closeSheet(A1); await openSheet(A1); await A1.p.waitForSelector('.s-sheet >> text=לאשר', { timeout: 15000 });
  await A1.p.click('.s-sheet >> text=לאשר');
  await A1.p.waitForSelector('.s-sheet >> text=אושר. ודאו', { timeout: 20000 });
  const approverCode = (await A1.p.locator('.s-sheet [role=status]').last().innerText()).match(/(\d{3} \d{3})/)?.[1];
  await A2.p.waitForSelector('.s-sheet >> text=קוד ההתאמה של המכשיר הזה', { timeout: 20000 });
  const newDeviceCode = (await A2.p.locator('.s-sheet >> text=קוד ההתאמה').innerText()).match(/(\d{3} \d{3})/)?.[1];
  ok('A2 approved via realtime; pairing codes match', approverCode && approverCode === newDeviceCode, `${approverCode} / ${newDeviceCode}`);

  // ---- 3. check from the other device, then switch ---------------------------------------------------
  await A2.p.click('.s-sheet >> text=בדיקת פתיחה מהמכשיר הזה');
  await waitText(A2, 'הבדיקה עברה');
  ok('A2 opened every encrypted copy and it matches', true, (await A2.p.locator('.s-sheet [role=status]').last().innerText()).slice(0, 80));
  await closeSheet(A1); await openSheet(A1);
  await A1.p.waitForSelector('.s-sheet >> text=מעבר להצפנה מלאה', { timeout: 15000 });
  await A1.p.click('.s-sheet >> text=מעבר להצפנה מלאה');
  await waitText(A1, 'הושלם: בשרת נשאר רק תוכן מוצפן');
  ok('switched to encrypted-only', true);
  await closeSheet(A1); await closeSheet(A2);

  // ---- 4. sync between authorized devices --------------------------------------------------------------
  await addExpense(A1, 64, 'הוצאה מוצפנת מ־A1');
  await reload(A2);
  ok('A2 reads old and new data after the switch', (await sees(A2, 'מכולת לדוגמה')) && (await sees(A2, 'הוצאה מוצפנת מ־A1')));

  // ---- 5. a family member on a new device -----------------------------------------------------------
  const B = await device('e2ee-test-b@nestly.test', 'B');
  ok('member B without key: data hidden, notice shown', !(await sees(B, 'מכולת לדוגמה')) && (await B.p.locator('.s-e2ee-notice').count()) > 0);
  await openSheet(B); await B.p.click('.s-sheet >> text=לבקש אישור ממכשיר אחר'); await B.p.waitForSelector('.s-sheet >> text=המכשיר ממתין לאישור');
  await openSheet(A2); await A2.p.waitForSelector('.s-sheet >> text=לאשר', { timeout: 15000 }); await A2.p.click('.s-sheet >> text=לאשר');
  await A2.p.waitForSelector('.s-sheet >> text=אושר. ודאו', { timeout: 20000 }); await closeSheet(A2);
  await B.p.waitForSelector('.s-sheet >> text=קוד ההתאמה של המכשיר הזה', { timeout: 20000 }); await closeSheet(B);
  await reload(B);
  ok('B approved by A2 and reads the data', (await sees(B, 'מכולת לדוגמה')) && (await sees(B, 'הוצאה מוצפנת מ־A1')));
  await addExpense(B, 33, 'הוצאה מוצפנת מ־B');
  await reload(A1);
  ok('A1 reads what B added', await sees(A1, 'הוצאה מוצפנת מ־B'));

  // ---- 6. the receipt photo opens only through the app ---------------------------------------------------
  const receipts = await rest(A1, `/rest/v1/family_state?family_id=eq.${FAM}&key=eq.nestly-receipts&select=value`);
  const plainPhoto = await rest(A1, `/storage/v1/object/receipt-photos/${photoPath}`);
  ok('readable photo deleted from storage', plainPhoto.status === 400 || plainPhoto.status === 404, 'status ' + plainPhoto.status);
  const encPhoto = await A1.p.evaluate(async ([SB, KEY, token, path]) => {
    const r = await fetch(`${SB}/storage/v1/object/receipt-photos/${path}.enc`, { headers: { apikey: KEY, Authorization: 'Bearer ' + token } });
    const bytes = new Uint8Array(await r.arrayBuffer()); return { status: r.status, head: String.fromCharCode(...bytes.slice(0, 5)), jpeg: bytes[0] === 0xff && bytes[1] === 0xd8 };
  }, [SB, KEY, A1.token, photoPath]);
  ok('stored photo is ciphertext (NENC1, not a JPEG)', encPhoto.status === 200 && encPhoto.head === 'NENC1' && !encPhoto.jpeg);
  ok('receipts row on server is an envelope', receipts.body?.[0]?.value?.nestly_enc === 1);
  // Through the app: open the receipt and its photo.
  await A1.p.goto(URL0 + `/finance?receipt=r-sample`, { waitUntil: 'networkidle' }); await A1.p.waitForTimeout(2500);
  await A1.p.click('text=צילום הקבלה המקורי').catch(() => {});
  const img = A1.p.locator('img.s-receipt-photo');
  const shown = await img.waitFor({ timeout: 10000 }).then(() => img.evaluate((i) => i.naturalWidth > 0)).catch(() => false);
  ok('photo decrypts and shows in the app', shown);
  await closeSheet(A1);

  // ---- 7. another family gets nothing ------------------------------------------------------------------------
  const C = await device('e2ee-test-c@nestly.test', 'C', false);
  const cState = await rest(C, `/rest/v1/family_state?family_id=eq.${FAM}&select=key`);
  const cWraps = await rest(C, `/rest/v1/family_key_wraps?family_id=eq.${FAM}&select=slot`);
  const cCrypto = await rest(C, `/rest/v1/family_crypto?family_id=eq.${FAM}&select=family_id`);
  const cDevices = await rest(C, `/rest/v1/family_devices?family_id=eq.${FAM}&select=id`);
  const cPhoto = await rest(C, `/storage/v1/object/receipt-photos/${photoPath}.enc`);
  const cInsert = await rest(C, `/rest/v1/family_devices`, { method: 'POST', body: JSON.stringify({ family_id: FAM, public_key: { kty: 'EC' } }) });
  ok('family C sees no rows, wraps, devices or photo of family A',
    cState.body.length === 0 && cWraps.body.length === 0 && cCrypto.body.length === 0 && cDevices.body.length === 0 && cPhoto.status >= 400 && cInsert.status >= 400,
    `state ${cState.body.length}, wraps ${cWraps.body.length}, crypto ${cCrypto.body.length}, devices ${cDevices.body.length}, photo ${cPhoto.status}, add-device ${cInsert.status}`);
  ok('family C still sees its own data', await sees(C, 'קנייה של משפחה ב'));
  // A plain write to an encrypted key is refused by the server (old tab / bug).
  const plainWrite = await rest(A1, '/rest/v1/family_state?on_conflict=family_id,key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ family_id: FAM, key: FIN, value: [{ id: 'x', title: 'plain' }] }) });
  ok('server refuses readable content for an encrypted key', plainWrite.status >= 400, 'status ' + plainWrite.status);

  // ---- 8. recovery on a brand-new device ----------------------------------------------------------------------
  const A3 = await device('e2ee-test-a@nestly.test', 'A3');
  ok('A3 (new device) cannot read before recovery', !(await sees(A3, 'מכולת לדוגמה')));
  await openSheet(A3);
  await A3.p.fill('.s-sheet input', 'ABCD-EFGH-JKLM-NPQR-STUV-WXYZ');
  await A3.p.click('.s-sheet >> text=לפתוח עם קוד השחזור');
  await A3.p.waitForSelector('.s-sheet [role=alert]', { timeout: 15000 });
  ok('wrong recovery code refused', (await A3.p.locator('.s-sheet [role=alert]').innerText()).includes('לא מתאים'));
  await A3.p.fill('.s-sheet input', code.toLowerCase());
  await A3.p.click('.s-sheet >> text=לפתוח עם קוד השחזור');
  await A3.p.waitForSelector('.s-sheet >> text=המכשיר קיבל את המפתח', { timeout: 20000 }); await closeSheet(A3);
  await reload(A3);
  ok('A3 recovered with the code and reads everything', (await sees(A3, 'מכולת לדוגמה')) && (await sees(A3, 'הוצאה מוצפנת מ־B')));

  // ---- 9. revoke A2: new key version; A2 no longer reads ---------------------------------------------------------
  const before = await rest(A1, `/rest/v1/family_crypto?family_id=eq.${FAM}&select=key_version`);
  await openSheet(A1);
  const a2Row = A1.p.locator('.s-e2ee-devices li').filter({ hasNotText: 'אייפון' }).filter({ hasText: 'ביטול גישה' }).first(); // A2 is the only non-phone
  await a2Row.locator('text=ביטול גישה').click();
  await A1.p.waitForSelector('.s-sheet >> text=הגישה בוטלה והמפתח הוחלף', { timeout: 30000 }); await closeSheet(A1);
  const after = await rest(A1, `/rest/v1/family_crypto?family_id=eq.${FAM}&select=key_version`);
  ok('revoking rotates the family key', after.body[0].key_version === before.body[0].key_version + 1, `v${before.body[0].key_version} → v${after.body[0].key_version}`);
  await addExpense(A1, 21, 'אחרי ביטול A2');
  const env = await rest(A1, `/rest/v1/family_state?family_id=eq.${FAM}&key=eq.${FIN}&select=value`);
  ok('new data uses the new key version', env.body[0].value.v === after.body[0].key_version);
  await reload(A2);
  ok('revoked A2 cannot read anymore', !(await sees(A2, 'אחרי ביטול A2')) && !(await sees(A2, 'מכולת לדוגמה')) && (await A2.p.locator('.s-e2ee-notice').count()) > 0);
  const revoked = await rest(A1, `/rest/v1/family_devices?family_id=eq.${FAM}&status=eq.revoked&select=id`);
  console.log('revoked device id (check its wraps in SQL):', revoked.body.map((d) => d.id).join(','));
  await reload(B); await reload(A3);
  ok('B and A3 (still approved) read the new data', (await sees(B, 'אחרי ביטול A2')) && (await sees(A3, 'אחרי ביטול A2')));

  console.log('recovery code (test family only):', code);
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await b.close();
})();
