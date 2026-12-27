const { chromium, devices } = require('playwright');
const FIN = 'nestly:preview:beit-cohen-shor-finance-transactions', REC = 'nestly:preview:nestly-receipts';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  await ctx.route('**/functions/v1/scan-receipt', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, analysis: { isReceipt: true, merchant: 'יוחננוף', date: '2026-11-30', total: 421.9, category: 'סופר', items: [{name:'טחינה',quantity:2,price:25.8},{name:'חלב',quantity:3,price:20.7}] } }) }));
  await ctx.addInitScript(([FIN]) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded','1');
    localStorage.setItem('nestly-active-user-scope','preview');
    for (const s of ['home','money','shopping','tasks','finance']) localStorage.setItem('nestly-tour-'+s,'done'); localStorage.setItem('nestly-promo-chanukah-trips-5787','seen');
    // the same purchase already came from a bank statement
    localStorage.setItem(FIN, JSON.stringify([{id:'st-1',title:'יוחננוף סניף 12',category:'סופר',amount:421.9,type:'expense',date:'2026-11-30',status:'done',source:'statement'}]));
  }, [FIN]);
  const p = await ctx.newPage(); const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  const scan = async () => {
    await p.setInputFiles('input[capture]', __dirname + '/sample-receipt.png'); await p.waitForTimeout(600);
    await p.click('text=סיימתי — לקרוא את הקבלה'); await p.waitForSelector('text=שום דבר לא נשמר עד שתאשרו');
  };
  await p.goto('http://localhost:3100/finance',{waitUntil:'networkidle'});
  await scan();
  console.log('match box shown:', await p.locator('.s-match').count() > 0);
  await p.click('text=אישור ושמירה'); await p.waitForSelector('.s-outcomes');
  console.log('saved:', (await p.locator('.s-outcomes li').allInnerTexts()).join(' || '));
  await p.click('.s-sheet button.s-text-button:has-text("סגירה")').catch(()=>{}); await p.waitForTimeout(300);
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(500);
  const sec = p.locator('[data-tour="receipts"]');
  await sec.scrollIntoViewIfNeeded();
  console.log('Dec shows:', (await sec.innerText()).replace(/\s+/g,' ').slice(0,140));
  console.log('Nov row:', (await sec.locator('.s-row').first().innerText()).replace(/\s+/g,' '));
  await sec.locator('.s-row').first().click(); await p.waitForTimeout(300);
  console.log('sheet hint:', await p.locator('.s-sheet .s-hint').first().innerText());

  const img = p.locator('img.s-receipt-photo'); await img.waitFor();
  console.log('photo loaded px:', await img.evaluate(i => i.naturalWidth+'x'+i.naturalHeight));
  await p.screenshot({path:'receipt-photo.png'});
  const counts = await p.evaluate(([FIN,REC]) => ({ exp: JSON.parse(localStorage.getItem(FIN)).filter(t=>t.amount===421.9).length, rec: JSON.parse(localStorage.getItem(REC)).length, link: JSON.parse(localStorage.getItem(REC))[0].expenseId }), [FIN,REC]);
  console.log('expenses of 421.9:', counts.exp, '| receipts:', counts.rec, '| linked to:', counts.link);
  // failure: device refuses the receipts write
  await p.goto('http://localhost:3100/finance',{waitUntil:'networkidle'});
  await p.evaluate((REC) => { const o = Storage.prototype.setItem; window.__restore = () => (Storage.prototype.setItem = o); Storage.prototype.setItem = function(k,v){ if (k===REC) throw new Error('QuotaExceeded'); return o.call(this,k,v); }; }, REC);
  await scan();
  console.log('scanned again is recognised:', await p.locator('#scan-twin-title').innerText());
  await p.click('text=זו קבלה אחרת'); await p.waitForTimeout(200);
  if (await p.locator('input[name=scan-match]').count()) await p.locator('input[name=scan-match]').last().check();
  await p.click('text=אישור ושמירה'); await p.waitForSelector('[role=alert]');
  console.log('failure msg:', await p.locator('.s-sheet [role=alert]').innerText());
  await p.evaluate(() => window.__restore());
  await p.click('text=לנסות לשמור שוב'); await p.waitForSelector('.s-outcomes');
  const after = await p.evaluate(([FIN,REC]) => ({ exp: JSON.parse(localStorage.getItem(FIN)).filter(t=>t.amount===421.9).length, rec: JSON.parse(localStorage.getItem(REC)).length }), [FIN,REC]);
  console.log('after retry (new purchase chosen): expenses', after.exp, 'receipts', after.rec);
  console.log('errors:', errs.join('|')||'none'); await b.close();
})();
