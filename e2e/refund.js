// Refund: "החזר זארה 120" lowers ביגוד instead of counting as income; switching it to "לא על הוצאה" makes it income again.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
const state = async (p) => clean(await p.locator('.s-hero-money').innerText()) + ' || ' + clean(await p.locator('.s-summary-list').innerText());
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  const today = new Date().toISOString().slice(0, 10);
  await ctx.addInitScript(([FIN, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    const t = (id,type,amount,category,title) => ({id,title,category,amount,type,date:today,status:'done'});
    localStorage.setItem(FIN, JSON.stringify([t('a','income',8000,'משכורת','משכורת'), t('b','expense',300,'ביגוד','זארה'), t('c','expense',500,'סופר','שופרסל')])); }, [FIN, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  console.log('before:', await state(p));
  await p.click('.s-income-link'); await p.keyboard.type('120'); await p.keyboard.press('Enter'); await p.keyboard.type('החזר זארה');
  console.log('form line:', clean(await p.locator('.s-quick-details').innerText()));
  await p.click('.s-quick-details'); await a11y(p, 'refund form');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  console.log('after refund:', await state(p));
  await p.click('.s-summary-row:has-text("ביגוד")'); await p.waitForTimeout(300);
  console.log('category sheet:', clean(await p.locator('.s-sheet .s-detail').innerText()), '|', clean(await p.locator('.s-sheet .s-list').last().innerText()));
  await p.click('.s-sheet .s-row-button:has-text("החזר")'); await p.waitForTimeout(400);
  await a11y(p, 'refund transaction sheet');
  console.log('tx hint:', clean(await p.locator('.s-sheet .s-hint').first().innerText()));
  await p.click('.s-sheet .s-chip:has-text("לא על הוצאה")'); await p.waitForTimeout(200);
  console.log('tx hint now:', clean(await p.locator('.s-sheet .s-hint').first().innerText()));
  await p.click('.s-sheet button:has-text("סיום")'); await p.waitForTimeout(400);
  await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(300);
  console.log('as income:', await state(p));
  console.log('stored:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).map(t => t.title + ':' + t.category + ':' + (t.refundOf || '-')).join(' | '), FIN));
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/refund-iPhone.png' });
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
