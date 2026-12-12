// "הורדת דוח": the month and the year as Excel — the file opens, right-to-left, with the screen's totals.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const readXlsx = (await import('read-excel-file/node')).default;
 const b = await chromium.launch();
 const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext({ ...opts, acceptDownloads: true });
  await ctx.addInitScript(([FIN, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    const t = (id, title, category, amount, type, extra) => ({ id, title, category, amount, type, date: today, status: 'done', ...extra });
    localStorage.setItem(FIN, JSON.stringify([t('a','משכורת','משכורת',8000,'income'), t('b','שופרסל','סופר',500,'expense'), t('c','החזר זארה','החזר',50,'income',{refundOf:'ביגוד'}), t('d','זארה','ביגוד',200,'expense',{installment:{group:'g',index:1,count:3,total:600}})])); }, [FIN, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  const hero = clean(await p.locator('.s-hero-money').innerText());
  await p.click('.s-report-link'); await p.waitForTimeout(300);
  console.log('sheet:', clean(await p.locator('.s-sheet .s-hint').innerText()));
  await a11y(p, 'report sheet');
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/report-iPhone.png' });
  for (const scope of ['month', 'year']) {
    if (scope === 'year') await p.click('.s-sheet .s-chip >> nth=1');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.s-sheet .s-primary')]);
    const file = __dirname + `/out/report-${name}-${scope}.xlsx`; await dl.saveAs(file);
    const sheets = await readXlsx(fs.readFileSync(file));
    const summary = sheets.find(s => s.sheet === 'סיכום').data, list = sheets.find(s => s.sheet === 'תנועות').data;
    const rtl = execSync(`unzip -p "${file}" xl/worksheets/sheet1.xml`).toString().includes('rightToLeft="1"');
    console.log(scope, '| name:', dl.suggestedFilename(), '| rtl:', rtl, '| summary:', summary.slice(2, 5).map(r => r.join('=')).join(' '), '| rows:', list.length - 1, '| refund row:', (list.find(r => r[1] === 'החזר זארה') || []).slice(3, 5).join(' '));
    console.log('  status:', clean(await p.locator('.s-sheet [role=status]').innerText().catch(() => '-')));
  }
  console.log('screen hero:', hero);
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
