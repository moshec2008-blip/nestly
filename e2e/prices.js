// Shopping prices from a scanned receipt reach list items with a slightly different name:
// "קטשופ אסם" gets the price of "קטשופ" (and says so); "מלפפון פרמיום" does not take "מלפפון חמוץ".
const { chromium, devices } = require('playwright');
const clean = (t) => t.replace(/\s+/g, ' ').trim();
(async () => { const b = await chromium.launch();
 for (const [name, opts] of [['iPhone', { ...devices['iPhone 14'] }], ['desktop', { viewport: { width: 1366, height: 900 } }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.addInitScript(() => { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded','1'); localStorage.setItem('nestly-active-user-scope','preview'); for (const s of ['home','money','shopping','tasks','finance','trips']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    const it = (id, title) => ({id,listName:'',title,quantity:'1',department:'',estimatedPrice:0,buyer:'',notes:'',purchased:false});
    localStorage.setItem('nestly:preview:beit-cohen-shor-shopping-items', JSON.stringify([it('a','קטשופ אסם'), it('b','מלפפון פרמיום'), it('c','חומץ 5%'), it('d','גבינה')]));
    const r = (id, title, price) => ({id,title,timesBought:1,usualQuantity:1,prices:[{price,date:'2026-12-03',store:'סופר'}]});
    localStorage.setItem('nestly:preview:nestly-shopping-regulars', JSON.stringify([r('1','קטשופ',9.9), r('2','מלפפון חמוץ',12.5), r('3','חומץ',4.5), r('4','גבינה',7)])); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3100/shopping', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  for (const t of ['קטשופ אסם','מלפפון פרמיום','חומץ 5%','גבינה']) {
    const row = p.locator('.s-row', { has: p.locator(`.s-row-title:text-is("${t}")`) });
    const sub = row.locator('.s-row-sub'); console.log(t, '->', (await sub.count()) ? clean(await sub.first().innerText()) : '(no price)');
  }
  if (name === 'iPhone') await p.screenshot({ path: __dirname + '/out/prices-iPhone.png' });
  console.log('errors:', errs.length); await ctx.close();
 }
 await b.close(); })();
