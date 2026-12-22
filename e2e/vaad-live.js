// The building committee app for real: the committee's phone and a neighbour's phone, one local database between them.
//   . e2e/vaad-db.sh ; npx next build && npx next start -p 3100 ; node e2e/vaad-live.js
const { chromium, devices } = require('playwright'); const { execFileSync } = require('child_process');
const BASE = process.env.BASE || 'http://localhost:3100', { VAAD_DB, SHOTS } = process.env;
const psql = sql => execFileSync('psql', [VAAD_DB, '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const lit = v => v == null ? 'null' : `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
let bad = 0; const ok = (n, p, e = '') => { if (!p) bad++; console.log(p ? '  ok  ' : '  FAIL', n, p ? '' : e); };
const today = new Date(); const ago = n => { const d = new Date(today.getFullYear(), today.getMonth() - n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
function seed() {
  const names = ['ארז', 'ברוש', 'גפן', 'דקל', 'הדס', 'זית', 'חרוב', 'לימון']; const start = ago(2);
  const records = names.flatMap((name, i) => [{ kind: 'account', id: `a${i + 1}`, data: { unit: `a${i + 1}`, num: String(i + 1), name: `משפחת ${name}`, start, ...(i === 0 ? { committee: true, access: true, phone: '050-000-0011', listed: true } : {}) } },
    ...[0, 1, 2].slice(0, i === 3 ? 1 : 3).map(m => ({ kind: 'payment', id: `p${i}-${m}`, data: { account: `a${i + 1}`, amount: 250, date: `${ago(2 - m)}-01`, how: 'מזומן' } }))]);
  const id = psql(`insert into public.vaad_buildings (name, data) values ('השניים 16', ${lit({ start, fees: [{ from: start, amount: 250 }], opening: 0, dueDay: 1, payInfo: 'העברה', perFloor: 4 })}) returning id`);
  psql(`insert into public.vaad_records (building_id, kind, id, data) select '${id}', r->>'kind', r->>'id', r->'data' from jsonb_array_elements(${lit(records)}::jsonb) r`);
  return psql(`select nestly_private.vaad_new_link('${id}', 'a1')`);
}
(async () => {
  const token = seed(); const b = await chromium.launch(); const errs = []; let offline = false;
  async function phone(url, opts = devices['iPhone 14']) {
    const ctx = await b.newContext({ ...opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
    // The database answers exactly as Supabase would: the same function, as the anonymous role.
    await ctx.route('**/rest/v1/rpc/*', r => {
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (offline) return r.abort(); if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers });
      const name = r.request().url().split('/rpc/')[1].split('?')[0];
      try { const body = psql(`set role anon; select to_json(public.${name}(${Object.entries(r.request().postDataJSON()).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return r.fulfill({ status: 200, headers, contentType: 'application/json', body: body || 'null' }); }
      catch (e) { return r.fulfill({ status: 400, headers, contentType: 'application/json', body: JSON.stringify({ message: /ERROR:\s+(.*)/.exec(e.stderr)?.[1] || String(e), code: 'P0001' }) }); }
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(7000); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(url);
    p.main = () => p.locator('main').innerText(); p.dlg = p.getByRole('dialog'); p.nav = t => p.getByRole('navigation').getByRole('button', { name: t }).click();
    p.shut = async () => { await p.keyboard.press('Escape'); await p.dlg.waitFor({ state: 'detached' }); }; p.back = async () => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
    p.shot = async n => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/live-${n}.png` }); } };
    return p;
  }
  try {
    const c = await phone(`${BASE}/216#d=${token}`); await c.getByText('סך החובות, כולל חודשים קודמים').waitFor(); await c.shot('committee');
    ok('real: no demo line', !/הדגמה|לא נשמר/.test(await c.locator('header').innerText())); ok('debt 500', /\n500 ₪/.test(await c.main()), await c.main());
    await c.getByRole('button', { name: 'אלפון דיירים' }).click(); ok('directory from the main screen', (await c.dlg.innerText()).includes('חסר טלפון ל־7')); await c.shut();
    // a personal link for apartment 4, which was closed
    await c.nav('הבניין'); await c.getByRole('button', { name: /משתמשים והרשאות/ }).click(); await c.shot('users'); await c.getByRole('button', { name: 'קישור אישי, דירה 4' }).click(); await c.shot('link-before');
    await c.dlg.getByRole('button', { name: 'פתיחת גישה ויצירת קישור' }).click(); await c.dlg.locator('pre').waitFor(); const url = await c.dlg.locator('pre').innerText(); await c.shot('link');
    ok('link made', /\/216#d=[0-9a-f]{64}$/.test(url)); ok('whatsapp text carries it', decodeURIComponent(await c.dlg.locator('a').getAttribute('href')).includes(url)); await c.shut();
    // the neighbour's phone
    const n = await phone(url.replace(/^https?:\/\/[^/]+/, BASE)); await n.getByRole('button', { name: 'דיווח על תשלום', exact: true }).waitFor(); await n.shot('neighbour');
    ok('neighbour has no committee switch', await n.getByRole('group', { name: 'תצוגה' }).count() === 0 && await n.getByRole('navigation').count() === 0 && await n.locator('.v-as').count() === 0);
    ok('own debt and the sums', /דירה 4, משפחת דקל/.test(await n.main()) && /7 מתוך 8/.test(await n.main())); ok('nobody else named', (await n.main()).match(/משפחת/g).length === 1);
    ok('directory comes before the building', (await n.main()).indexOf('אלפון דיירים') < (await n.main()).indexOf('מצב הבניין'));
    await n.getByRole('button', { name: /אלפון דיירים/ }).click(); ok('sees who agreed', (await n.dlg.innerText()).includes('משפחת ארז')); await n.dlg.getByRole('button', { name: 'הוספת טלפון' }).click(); await n.dlg.getByLabel('טלפון', { exact: true }).fill('050-000-0014'); await n.dlg.getByLabel('של מי המספר').selectOption('husband'); await n.dlg.getByRole('button', { name: 'הוספת מספר נוסף' }).click(); await n.dlg.getByLabel('טלפון 2').fill('050-000-0024'); await n.dlg.getByLabel('של מי המספר').nth(1).selectOption('wife'); await n.dlg.getByRole('switch').nth(1).check(); await n.shot('numbers'); await n.dlg.getByRole('button', { name: 'שמירה' }).click(); await n.dlg.getByText('מוצג לשכנים', { exact: true }).waitFor(); await n.shut();
    await n.getByRole('button', { name: 'דיווח על תשלום', exact: true }).click(); await n.dlg.getByRole('button', { name: 'שליחה לוועד' }).click(); await n.getByText('ממתין לאישור הוועד').waitFor();
    await n.getByRole('button', { name: 'דיווח חדש' }).click(); await n.dlg.getByLabel('מה לא תקין').fill('מעקה רופף'); await n.dlg.locator('input[type=file]').setInputFiles('public/icon-192.png'); await n.dlg.locator('.v-photo').waitFor(); await n.dlg.getByRole('button', { name: 'שליחה לוועד' }).click(); await n.getByText('מעקה רופף').waitFor();
    await n.getByRole('button', { name: /הודעות עם הוועד/ }).click(); await n.dlg.getByLabel('הודעה', { exact: true }).fill('שילמתי בהעברה'); await n.dlg.getByRole('button', { name: 'שליחה' }).click(); await n.dlg.getByText('שילמתי בהעברה').waitFor(); await n.shut();
    // it reaches the committee's phone
    await c.back(); await c.nav('גבייה'); await c.getByRole('button', { name: 'אלפון דיירים' }).click(); const four = await c.dlg.locator('.v-directory > li').nth(3).innerText(); ok('both numbers, whose, and which is shown', /0014\s*הבעל · רק הוועד רואה[^]*0024\s*האישה · מוצג לשכנים/.test(four), four); await c.shot('numbers-committee'); await c.shut(); const nav = await c.getByRole('navigation').innerText(); ok('committee is told of all three', (nav.match(/ממתינים/g) || []).length === 3, nav); await c.nav('גבייה'); await c.shot('claim');
    await c.getByRole('button', { name: 'התקבל', exact: true }).click(); await c.getByText('שכנים דיווחו').waitFor({ state: 'detached' }); ok('debt settled', /\n0 ₪/.test(await c.main()), await c.main());
    await c.nav('תקלות'); await c.getByRole('button', { name: /מעקה/ }).click(); await c.dlg.locator('.v-photo').waitFor(); await c.dlg.getByLabel('מצב').selectOption('working'); await c.dlg.getByRole('button', { name: 'שמירת העדכון' }).click(); await c.dlg.waitFor({ state: 'detached' });
    await c.nav('שכנים'); await c.getByRole('button', { name: /דירה 4, .*שילמתי בהעברה/ }).click(); await c.dlg.getByLabel('הודעה', { exact: true }).fill('התקבל, תודה'); await c.dlg.getByRole('button', { name: 'שליחה' }).click(); await c.dlg.getByText('התקבל, תודה').waitFor(); await c.shut();
    // and back to the neighbour, also after a reload
    await n.back(); const seen = await n.main(); ok('neighbour: no debt, new message, fault in care', seen.includes('אין חוב') && seen.includes('הודעה חדשה') && /מעקה רופף\s*בטיפול/.test(seen), seen); await n.shot('neighbour-after');
    await n.reload(); await n.getByText('אין חוב').first().waitFor(); ok('kept after reload', (await n.main()).includes('מעקה רופף')); await c.reload(); await c.getByText('סך החובות, כולל חודשים קודמים').waitFor(); ok('kept for the committee', /8 מתוך 8/.test(await c.main()));
    // the committee member's own apartment
    await c.getByRole('button', { name: 'הדירה שלי' }).click(); ok('own apartment, no choosing', (await c.main()).includes('דירה 1, משפחת ארז') && await c.locator('.v-as').count() === 0); await c.getByRole('button', { name: 'ועד', exact: true }).click();
    // the last committee member cannot step down; a failure is said and nothing changes
    await c.nav('הבניין'); await c.getByRole('button', { name: /משתמשים והרשאות/ }).click(); await c.dlg.getByLabel('הרשאה, דירה 1', { exact: true }).selectOption('neighbour'); await c.getByText('חייב להישאר לפחות חבר ועד אחד').waitFor(); ok('last committee member stays', await c.dlg.getByLabel('הרשאה, דירה 1', { exact: true }).inputValue() === 'committee'); await c.shut();
    offline = true; await c.nav('גבייה'); await c.getByRole('button', { name: 'הבניין', exact: true }).first().click(); await c.locator('.v-window').filter({ hasText: 'חרוב' }).click(); await c.dlg.getByRole('button', { name: 'רישום תשלום' }).click(); await c.dlg.getByRole('button', { name: 'שמירת התשלום' }).click(); await c.dlg.getByText('לא נשמר').waitFor(); ok('offline: said, not lost', await c.dlg.getByLabel(/סכום/).inputValue() === '250'); await c.shot('offline');
    offline = false; await c.dlg.getByRole('button', { name: 'שמירת התשלום' }).click(); await c.dlg.waitFor({ state: 'detached' }); ok('and then saved once', psql(`select count(*) from public.vaad_records where kind='payment' and data->>'account'='a7' and building_id=(select building_id from public.vaad_links where token_hash=nestly_private.vaad_hash('${token}'))`) === '4');
    // hiding, blocking, replacing the link
    await c.nav('הבניין'); await c.getByRole('button', { name: 'מה השכנים רואים' }).click(); await c.dlg.getByLabel('המצב הכללי').selectOption('names'); await c.waitForTimeout(500); await c.shut(); await n.back(); ok('names reach the neighbour from the database', /ברוש\s*שולם/.test(await n.main()) && /חרוב\s*זכות 250 ₪/.test(await n.main()), await n.main());
    await c.nav('הבניין'); await c.getByRole('button', { name: 'מה השכנים רואים' }).click(); await c.dlg.getByRole('switch', { name: /פתוחים לשכנים/ }).uncheck(); await c.shut(); await c.getByText('הכול מוסתר').waitFor(); await n.back(); ok('hidden at once', (await n.main()).includes('הנתונים סגורים') && !/₪/.test(await n.main())); await c.nav('הבניין'); await c.getByRole('button', { name: 'מה השכנים רואים' }).click(); await c.dlg.getByRole('switch', { name: /פתוחים לשכנים/ }).check(); await c.shut(); await c.getByText('הנתונים פתוחים לשכנים').waitFor();
    await c.getByRole('button', { name: /משתמשים והרשאות/ }).click(); await c.dlg.getByLabel('הרשאה, דירה 4', { exact: true }).selectOption('blocked'); await c.waitForTimeout(500); await n.back(); ok('blocked at once', (await n.main()).includes('הגישה עוד לא פתוחה') && !/₪|מעקה/.test(await n.main())); await n.shot('blocked');
    await c.dlg.getByRole('button', { name: 'קישור אישי, דירה 4' }).click(); await c.dlg.getByRole('button', { name: 'החלפה בקישור חדש' }).click(); await c.dlg.locator('pre').waitFor(); const next = await c.dlg.locator('pre').innerText(); await n.back(); ok('old link stops', (await n.main()).includes('הקישור לא נפתח')); await n.shot('replaced');
    const m = await phone(next.replace(/^https?:\/\/[^/]+/, BASE), { ...devices['iPhone SE'], colorScheme: 'dark' }); await m.getByText('אלפון דיירים').waitFor(); ok('new link works', true); ok('no side scroll', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await m.shot('dark');
    // replacing one's own link keeps this page open
    await c.shut(); await c.getByRole('button', { name: /משתמשים והרשאות/ }).click(); await c.dlg.getByRole('button', { name: 'קישור אישי, דירה 1' }).click(); await c.dlg.getByRole('button', { name: 'החלפה בקישור חדש' }).click(); await c.dlg.locator('pre').waitFor(); await c.shut(); await c.reload(); await c.getByText('סך החובות, כולל חודשים קודמים').waitFor(); ok('own link replaced, still in', !c.url().includes(token));
    const w = await phone(`${BASE}/216#d=${'0'.repeat(64)}`); await w.getByText('הקישור לא נפתח').waitFor(); ok('wrong link shows nothing', !/משפחת/.test(await w.locator('body').innerText()));
    ok('no page errors', !errs.length, errs.join(' | '));
  } catch (e) { ok('flow', false, e.message.split('\n').slice(0, 4).join(' ')); if (SHOTS) for (const [i, ctx] of b.contexts().entries()) await ctx.pages()[0].screenshot({ path: `${SHOTS}/live-error${i}.png` }); }
  await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
