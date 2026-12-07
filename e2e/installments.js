// Installments: "זארה 1200" in 6 payments → 6 monthly expenses, this month counts 200; delete removes the whole purchase.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.waitForTimeout(400); await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  const today = new Date().toISOString().slice(0, 10);
  await ctx.addInitScript(([FIN, today]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    localStorage.setItem(FIN, JSON.stringify([{id:'a',title:'משכורת',category:'משכורת',amount:8000,type:'income',date:today,status:'done'}])); }, [FIN, today]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.click('.s-big-out'); await p.keyboard.type('1200'); await p.keyboard.press('Enter'); await p.keyboard.type('מעיל זארה');
  await p.click('.s-quick-details'); await p.click('.s-sheet .s-chip:text-is("6")');
  console.log('hint:', clean(await p.locator('.s-sheet .s-hint').last().innerText()));
  console.log('line:', clean(await p.locator('.s-quick-details').innerText()));
  await a11y(p, 'form with installments');
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/installments-iPhone.png' });
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  console.log('hero:', clean(await p.locator('.s-hero-money').innerText()));
  console.log('stored:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).filter(t => t.installment).map(t => t.date.slice(0, 7) + ':' + t.amount + ':' + t.installment.index).join(' | '), FIN));
  await p.click('.s-row-button:has-text("מעיל זארה")'); await p.waitForTimeout(400);
  console.log('sheet:', clean(await p.locator('.s-sheet .s-detail').innerText()));
  await a11y(p, 'installment sheet');
  await p.click('.s-sheet .s-danger'); await p.waitForTimeout(300);
  console.log('after delete:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).length, FIN), 'transactions');
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
