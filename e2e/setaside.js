const { chromium, devices } = require('playwright');
const fs = require('fs');
const axe = (() => { try { return fs.readFileSync(process.env.AXE_PATH || '', 'utf8'); } catch { return ''; } })();
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions';
async function a11y(p, label) { if (!axe) return; await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21aa'] })).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target.join(' ')));
  console.log('  axe', label, v.length ? v.join(' | ') : 'clean'); }
const rows = async (p) => (await p.locator('.s-setaside .s-row').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join(' || ');
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(([FIN]) => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    const t = (id,type,amount,category,date) => ({id,title:category,category,amount,type,date,status:'done'});
    localStorage.setItem(FIN, JSON.stringify([t('a','income',10000,'משכורת','2026-11-01'), t('b','income',12000,'משכורת','2026-12-01'), t('c','income',500,'החזר','2026-12-02'), t('d','expense',700,'צדקה','2026-11-20'), t('e','expense',900,'סופר','2026-12-02')])); }, [FIN]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/finance', { waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  await p.click('text=הפרשות: מעשרות, חגים ושמחות'); await p.waitForTimeout(200);
  await a11y(p, 'choose sheet');
  await p.click('.s-choice-row:has-text("מעשרות")');
  await p.fill('input[placeholder="למשל 10"]', '10'); await p.fill('input[type=month]', '2026-11');
  await p.click('.s-sheet .s-chip:has-text("החזר")'); await p.waitForTimeout(400);
  await a11y(p, 'maaser sheet');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  console.log('maaser row:', await rows(p));
  await p.click('text=רישום נתינה'); await p.keyboard.type('500'); await p.keyboard.press('Enter'); await p.keyboard.type('קופת העיר');
  console.log('give form line:', (await p.locator('.s-quick-details').innerText()).replace(/\s+/g, ' '));
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  console.log('after giving:', await rows(p));
  await p.click('.s-setaside button:has-text("+ הוספה")'); await p.click('.s-sheet .s-chip:has-text("פסח")');
  await p.locator('.s-field:has-text("כמה צריך") input').fill('2700'); await p.locator('.s-field:has-text("כמה כבר") input').fill('900');
  console.log('pesach preview:', (await p.locator('.s-sheet .s-detail').innerText()), '|', await p.locator('.s-sheet .s-hint').innerText());
  await a11y(p, 'goal sheet');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  await p.click('.s-setaside button:has-text("+ הוספה")'); await p.click('.s-choice-row:has-text("שמחה")');
  await p.fill('input[placeholder="למשל: חתונה של יעקב"]', 'חתונה'); await p.fill('.s-sheet input[type=date]', '2027-06-01');
  await p.locator('.s-field:has-text("כמה צריך") input').fill('10000');
  await p.click('.s-sheet button[type=submit]'); await p.waitForTimeout(300);
  console.log('total:', await p.locator('.s-setaside-total').innerText());
  console.log('rows:', await rows(p));
  await p.click('.s-setaside-action:has-text("הפרשנו")'); await p.waitForTimeout(300);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(300); await p.click('.s-planning-toggle');
  console.log('after put aside + reload:', await rows(p), '| done marks:', await p.locator('.s-setaside-amount:has-text("הופרש החודש")').count(), '| total:', await p.locator('.s-setaside-total').innerText().catch(() => '-'));
  console.log('transactions:', await p.evaluate((FIN) => JSON.parse(localStorage.getItem(FIN)).map(t => t.title + ':' + t.amount + ':' + t.category).join(' | '), FIN));
  await a11y(p, '/finance');
  if (name === 'iPhone') { await p.locator('.s-setaside').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/out/setaside-iPhone.png' }); }
  console.log('errors:', errs.join('|') || 'none'); await ctx.close(); }
 await b.close(); })();
