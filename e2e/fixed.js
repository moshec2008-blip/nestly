// Fixed payments: a standing order is recorded by itself (once); a "pay ourselves" bill becomes a task whose "כמה שולם?" is prefilled.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
const TASKS = 'nestly:preview:beit-cohen-shor-family-tasks';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
const fixedExp = (p) => p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN) || '[]').filter(t => t.type === 'expense').map(t => t.title + ':' + t.amount + (t.id.startsWith('fixed-') ? ':auto' : '')).join(' | '), FIN);
(async () => { const b = await chromium.launch();
 // Always the 10th: near the month's end the reminder rightly waits for next month.
 const now = new Date(); now.setDate(10); const day = 10;
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance','tasks']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen'); });
  const p = await ctx.newPage(); await p.clock.setFixedTime(now); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  await p.click('text=תשלומים קבועים: ארנונה, ועד בית, ביטוח');
  await p.fill('input[placeholder="למשל: ארנונה"]', 'ועד בית'); await p.fill('.s-sheet input[placeholder="₪"]', '300'); await p.fill('input[placeholder="למשל 10"]', String(day));
  console.log('form hints:', (await p.locator('.s-sheet .s-hint').allInnerTexts()).map(clean).join(' / '));
  await a11y(p, 'fixed form');
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/fixed-form-iPhone.png' });
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(500);
  await p.click('.s-fixed button:has-text("+ הוספה")');
  await p.fill('input[placeholder="למשל: ארנונה"]', 'ארנונה'); await p.click('.s-sheet .s-chip:has-text("משלמים בעצמנו")');
  await p.fill('.s-sheet input[placeholder="₪"]', '450'); await p.fill('input[placeholder="למשל 10"]', String(Math.min(28, day + 2)));
  console.log('remind hint:', clean(await p.locator('.s-sheet .s-hint').first().innerText()));
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(500);
  console.log('card:', clean(await p.locator('.s-fixed').innerText()));
  console.log('expenses:', await fixedExp(p), '| tasks:', await p.evaluate((T) => JSON.parse(localStorage.getItem(T) || '[]').map(t => t.title + '@' + t.dueDate).join(' | '), TASKS));
  await a11y(p, '/finance');
  if (name === 'iPhone') { await p.locator('.s-fixed').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/out/fixed-iPhone.png' }); }
  await p.goto('http://localhost:3100/tasks', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.locator('li:has-text("לשלם ארנונה") button').first().click(); await p.waitForSelector('.s-paid');
  console.log('prompt:', clean(await p.locator('.s-paid-title').innerText()), '| amount:', await p.locator('.s-paid input[aria-label="כמה יצא"]').inputValue(), '|', clean(await p.locator('.s-paid .s-hint').innerText()));
  await p.click('.s-paid button[type=submit]'); await p.waitForTimeout(300);
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(500); await p.click('.s-planning-toggle');
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500); await p.click('.s-planning-toggle');
  console.log('card after:', clean(await p.locator('.s-fixed .s-list').innerText()));
  console.log('expenses after reload:', await fixedExp(p));
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
