// /216 by secret link. CODE=<code> DEBT=4,495 BASE=... [MOCK=1] node e2e/vaad-link.js  (prints no names)
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3100', { CODE, DEBT, SHOT } = process.env;
(async () => {
  const b = await chromium.launch(); let bad = 0; const ok = (n, p) => { if (!p) bad++; console.log(p ? '  ok  ' : '  FAIL', n); };
  const ctx = await b.newContext({ ...devices['iPhone 14'] }); if (process.env.MOCK) { // no database in reach: the same shape, fictional names
    const counts = [2, 6, 6, 4, 6, 6, 4, 6, 6, 5, 6, 6, 4, 6, 0, 6, 5];
    const records = counts.flatMap((n, i) => [{ kind: 'account', id: `a${i}`, data: { unit: `a${i}`, num: String(i + 1), name: `דייר ${i + 1}`, start: '2026-07', access: true } },
      ...Array.from({ length: n }, (_, m) => ({ kind: 'payment', id: `p${i}-${m}`, data: { account: `a${i}`, amount: 250, date: `2026-${String(m + 7).padStart(2, '0')}-01`, how: 'לפי הטבלה' } })), ...(i ? [] : [{ kind: 'payment', id: 'x', data: { account: 'a0', amount: 5, date: '2026-09-01', how: 'לפי הטבלה' } }])]);
    const body = { building: { name: 'הבניין שלי', data: { perFloor: 4, start: '2026-07', fees: [{ from: '2026-07', amount: 250 }], opening: 0, payInfo: '' } }, records };
    await ctx.route('**/rest/v1/rpc/vaad_preview', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: r.request().method() === 'OPTIONS' ? '' : JSON.stringify(r.request().postDataJSON().p_token === CODE ? body : null) }));
  }
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const main = () => p.locator('main').innerText(); const dlg = p.getByRole('dialog');
  await p.goto(`${BASE}/216#k=${CODE}`); await p.getByText('סך החובות, כולל חודשים קודמים').waitFor();
  ok('real debt', (await main()).includes(DEBT)); ok('marked real', (await p.locator('header').innerText()).includes('נתוני אמת')); if (SHOT) await p.screenshot({ path: SHOT });
  await p.getByRole('button', { name: 'הבניין', exact: true }).first().click(); await p.locator('.v-window[data-debt]').first().click(); await dlg.getByRole('button', { name: /סימון הכול כשולם/ }).click(); await dlg.waitFor({ state: 'detached' });
  ok('a payment changes the debt', !(await main()).includes(DEBT)); ok('code stays in the address', p.url().endsWith(CODE));
  await p.getByRole('button', { name: 'שכן', exact: true }).click(); await p.getByText('עדכונים מהוועד').waitFor(); ok('neighbour view', true);
  await p.reload(); await p.getByText('סך החובות, כולל חודשים קודמים').waitFor(); ok('reload restores', (await main()).includes(DEBT));
  const q = await ctx.newPage(); await q.goto(`${BASE}/216#k=${'x'.repeat(43)}`); await q.getByText('הקישור לא נפתח').waitFor({ timeout: 9000 }); ok('wrong code shows nothing', !/משפחת|דירה \d/.test(await q.locator('body').innerText()));
  const r = await ctx.newPage(); await r.goto(`${BASE}/216`); await r.getByText('סך החובות, כולל חודשים קודמים').waitFor(); ok('plain link stays fictional', (await r.locator('body').innerText()).includes('נתונים בדויים'));
  ok('no page errors', !errs.length); await b.close(); console.log(bad ? 'FAILED' : 'ALL OK');
})().catch(e => { console.log('FAILED', e.message.slice(0, 300)); process.exit(1); });
