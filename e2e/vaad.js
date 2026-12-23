// The open /216 demo on a normal build (not the preview one): no account, no server, all flows.
//   npx next build && npx next start -p 3100 ; node e2e/vaad.js
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3100', SHOTS = process.env.SHOTS;
let bad = 0;
const ok = (name, pass, extra = '') => { if (!pass) bad++; console.log(pass ? '  ok  ' : '  FAIL', name, extra); };
async function run(b, name, opts) {
  const out = []; const say = (n, p, e) => out.push([`${name}: ${n}`, p, e]);
  const ctx = await b.newContext({ ...opts, locale: 'he-IL' });
  const calls = [];
  // Nothing leaves the site: record and stop any other address.
  await ctx.route(u => u.hostname !== new URL(BASE).hostname, r => { calls.push(r.request().method() + ' ' + r.request().url().split('?')[0]); r.abort(); });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  // A day after the due day, whatever today is: an unpaid month is then a debt.
  const now = new Date(); now.setDate(22); await p.clock.setFixedTime(now);
  const shot = async n => SHOTS && p.screenshot({ path: `${SHOTS}/${name}-${n}.png` });
  const wide = async n => say(`no side scroll: ${n}`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const main = () => p.locator('main').innerText(); const dlg = p.getByRole('dialog');
  const tab = t => p.getByRole('navigation').getByRole('button', { name: t }).click();
  const closed = () => dlg.waitFor({ state: 'detached' });
  try {
    await p.goto(BASE + '/216'); await p.getByText('סך החובות, כולל חודשים קודמים').waitFor();
    const body = await p.locator('body').innerText();
    say('opens without sign-in', !/Google|סיסמה|התחבר/.test(body)); say('marked as demo', body.includes('נתונים בדויים'));
    const paper = () => p.locator('.v-app').evaluate(e => getComputedStyle(e).backgroundColor); const before0 = await paper(); const [from, to] = opts.colorScheme === 'dark' ? ['בהיר', 'כהה'] : ['כהה', 'בהיר'];
    await p.getByRole('button', { name: 'מצב ' + from }).click(); const other0 = await paper(); await shot('theme'); await p.reload(); await p.getByRole('button', { name: 'מצב ' + to }).waitFor(); say('chosen look is kept', other0 !== before0 && await paper() === other0); await p.getByRole('button', { name: 'מצב ' + to }).click(); say('and back', await paper() === before0 && await p.evaluate(() => localStorage.getItem('vaad-theme')) === null);
    const door = p.getByRole('link', { name: /^by Nestly/ }); say('way to Nestly', await door.getAttribute('href') === '/login' && await door.getAttribute('target') === '_blank'); say('opens on who has to pay', await p.locator('.v-debtor').count() > 0); await shot('first'); await p.getByRole('button', { name: 'הבניין', exact: true }).first().click(); say('names in windows', /9\s*אורן/.test(await p.locator('.v-window').first().innerText())); say('start debt 1500', (await main()).includes('1,500')); await wide('dues'); await shot('dues');
    // a month in the table also takes what is missing before it, and says so
    await p.getByRole('button', { name: 'טבלה', exact: true }).click(); await p.locator('.v-table tr').filter({ hasText: 'חרוב' }).locator('.v-missing').nth(1).click(); await p.waitForTimeout(300); await shot('pay-month');
    say('earlier months are named', /\S+–\S+/.test(await dlg.locator('.v-paying').innerText()) && /750 ₪[^]*3 חודשים/.test(await dlg.locator('.v-paying').innerText()), await dlg.locator('.v-paying').innerText());
    await dlg.getByLabel(/סכום/).fill('300'); say('a smaller sum is told apart', /חלק מ[^]*50 ₪/.test(await dlg.locator('.v-paying').innerText())); await shot('pay-part'); await p.keyboard.press('Escape'); await closed(); await p.getByRole('button', { name: 'הבניין', exact: true }).first().click();
    // payment
    await p.locator('.v-window').filter({ hasText: '1,000' }).click(); await shot('account');
    say('whatsapp has no number', /wa\.me\/\?text=/.test(await dlg.locator('a.s-whatsapp-button').getAttribute('href')));
    await dlg.getByRole('button', { name: 'תשלום בסכום אחר' }).click();
    say('suggests the debt', await dlg.getByLabel(/סכום/).inputValue() === '1000'); say('says what is paid', /תשלום[^]*1,000 ₪/.test(await dlg.locator('.v-paying').innerText()), await dlg.locator('.v-paying').innerText()); say('one date format', /^\d\d\.\d\d\.\d{4}$/.test(await dlg.locator('.v-day > span').innerText())); await shot('pay');
    await dlg.getByRole('button', { name: 'שמירת התשלום' }).click(); await closed();
    say('debt falls to 500', /סך החובות, כולל חודשים קודמים\s*500/.test(await main()));
    // one tap, and back; a double tap must not reach the next neighbour
    await p.getByRole('button', { name: /^לתשלום/ }).click(); await wide('list'); await shot('list');
    await p.getByRole('button', { name: /^סימון כשולם, דירה 4,/ }).evaluate(e => e.scrollIntoView({ block: 'center' })); const spot = await p.getByRole('button', { name: /^סימון כשולם, דירה 4,/ }).boundingBox(); await p.mouse.dblclick(spot.x + 20, spot.y + 20); await p.waitForTimeout(300);
    say('double tap pays one', /סך החובות, כולל חודשים קודמים\s*250/.test(await main()) && (await p.locator('.v-done').count()) === 1, (await main()).split('\n')[2]);
    await p.getByRole('button', { name: 'ביטול', exact: true }).click(); await p.waitForTimeout(700);
    await p.getByRole('button', { name: /^סימון כשולם, דירה 4,/ }).click(); await p.getByRole('button', { name: 'ביטול', exact: true }).waitFor(); say('one tap pays', /סך החובות, כולל חודשים קודמים\s*250/.test(await main())); await shot('paid');
    await p.getByRole('button', { name: 'ביטול', exact: true }).click(); await p.getByText('סך החובות, כולל חודשים קודמים').waitFor(); await p.waitForTimeout(700); say('undo brings it back', /סך החובות, כולל חודשים קודמים\s*500/.test(await main()));
    // a neighbour's "I paid" waits for the committee
    say('nav badge is small', await p.locator('.v-badge').first().evaluate(e => e.offsetHeight < 30)); say('claim is waiting', (await main()).includes('שכנים דיווחו ששילמו')); await p.getByRole('button', { name: 'התקבל', exact: true }).click(); await p.waitForTimeout(200); say('approved claim lowers the debt', /סך החובות, כולל חודשים קודמים\s*250/.test(await main()) && !(await main()).includes('שכנים דיווחו'));
    await p.getByRole('button', { name: 'ביטול', exact: true }).click(); await p.waitForTimeout(200); say('approval undone', /סך החובות, כולל חודשים קודמים\s*500/.test(await main()));
    // a slipped zero is said before saving
    await p.getByRole('button', { name: /^דירה 4, / }).click(); await dlg.getByRole('button', { name: 'תשלום בסכום אחר' }).click(); await dlg.getByLabel(/סכום/).fill('2500'); say('says what the extra means', (await dlg.innerText()).includes('9 חודשים')); await shot('extra'); await p.keyboard.press('Escape'); await closed();
    // table
    await p.getByRole('button', { name: 'טבלה', exact: true }).click(); await wide('table'); await shot('table');
    await p.getByRole('button', { name: /^חובות מלפני/ }).click(); await dlg.getByLabel('חוב ישן, דירה 1', { exact: true }).fill('600'); await dlg.getByLabel('חוב ישן, דירה 2', { exact: true }).fill('100'); await p.waitForTimeout(300); say('total and save stay in view', await dlg.getByRole('button', { name: 'שמירה' }).evaluate(e => e.getBoundingClientRect().bottom <= innerHeight) && await dlg.locator('.v-form-foot').innerText().then(t => t.includes('700'))); await shot('old-debts'); await dlg.getByRole('button', { name: 'שמירה' }).click(); await closed();
    await p.getByRole('button', { name: /דירה 1, חוב קודם: חסר 600/ }).click(); await dlg.getByLabel(/סכום/).fill('400'); await dlg.getByRole('button', { name: 'שמירת התשלום' }).click(); await closed(); say('old debt goes down, months untouched', await p.getByRole('button', { name: /דירה 1, חוב קודם: חסר 200/ }).count() === 1 && await p.getByRole('button', { name: /^דירה 1, .*: חסר/ }).count() === 1); await wide('old column'); await shot('table-old'); await p.locator('.v-table th button').first().click(); await dlg.getByText('על חשבון חוב קודם').waitFor(); await dlg.locator('.v-line').filter({ hasText: 'על חשבון חוב קודם' }).getByRole('button').click(); await dlg.getByText('על חשבון חוב קודם').waitFor({ state: 'detached' }); await p.keyboard.press('Escape'); await closed();
    await p.getByRole('button', { name: /^חובות מלפני/ }).click(); await dlg.getByLabel('חוב ישן, דירה 1', { exact: true }).fill(''); await dlg.getByLabel('חוב ישן, דירה 2', { exact: true }).fill(''); await dlg.getByRole('button', { name: 'שמירה' }).click(); await closed(); say('column goes when nothing is owed', await p.locator('.v-table thead').innerText().then(t => !t.includes('קודם')));
    await p.locator('.v-missing').first().click(); say('cell opens payment', await dlg.getByLabel(/סכום/).inputValue() === '250');
    await p.keyboard.press('Escape'); await closed();
    await p.getByRole('button', { name: 'הבניין', exact: true }).first().click();
    // two apartments made one: the other number is drawn, and not counted
    await p.locator('.v-window').filter({ hasText: 'שקד' }).click(); await dlg.getByRole('button', { name: 'עריכת פרטים' }).click(); await dlg.getByLabel(/חוברה לדירה/).fill('9'); await dlg.getByRole('button', { name: 'שמירה' }).click(); say('taken number refused', (await dlg.innerText()).includes('כבר רשום')); await dlg.getByLabel(/חוברה לדירה/).fill('14'); await dlg.getByRole('button', { name: 'שמירה' }).click(); await closed();
    say('joined window', await p.locator('.v-window').count() === 13 && (await p.locator('.v-window').filter({ hasText: 'מחובר ל־12' }).count()) === 1 && /מתוך 12/.test(await main())); await wide('joined'); await shot('joined');
    await p.locator('.v-window').filter({ hasText: 'מחובר ל־12' }).click(); await dlg.getByRole('button', { name: 'עריכת פרטים' }).click(); await dlg.getByLabel(/חוברה לדירה/).fill(''); await dlg.getByRole('button', { name: 'שמירה' }).click(); await closed();
    // changeover
    await p.locator('.v-window').nth(0).click(); await dlg.getByRole('button', { name: 'החלפת דיירים' }).click();
    await dlg.getByLabel('שם הדייר החדש').fill('משפחת חדשה');
    const d = new Date(); d.setMonth(d.getMonth() - 1, 16); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-16`;
    await dlg.getByLabel('יום הכניסה').fill(iso); await shot('move');
    await dlg.getByRole('button', { name: 'פתיחת חשבון' }).click(); await dlg.getByText('דיירים אחרים בדירה').waitFor(); await shot('moved');
    say('newcomer account open', (await dlg.innerText()).includes('משפחת חדשה'));
    say('total debt kept', /סך החובות, כולל חודשים קודמים\s*(500|625)/.test(await main()), (await main()).split('\n')[1]);
    await dlg.getByRole('button', { name: 'ביטול ההחלפה' }).click(); await closed(); say('undo restores 500', /סך החובות, כולל חודשים קודמים\s*500/.test(await main()));
    // cash + project
    await tab('קופה'); await wide('cash'); await shot('cash'); const before = await main();
    await p.getByRole('button', { name: 'הוצאה חדשה' }).click(); await dlg.getByLabel('סכום בשקלים').fill('100'); await dlg.getByRole('button', { name: 'שמירת ההוצאה' }).click(); await closed();
    const n = t => Number(/בקופת הוועד\s*([\d,]+)/.exec(t)[1].replace(/,/g, '')); say('fund down by 100', n(before) - n(await main()) === 100);
    await p.getByRole('button', { name: /100 ₪/ }).first().click(); await dlg.getByLabel('סכום בשקלים').fill('40'); await dlg.getByRole('button', { name: 'שמירת ההוצאה' }).click(); await closed(); say('expense corrected', n(before) - n(await main()) === 40);
    await p.getByRole('button', { name: /40 ₪/ }).first().click(); await shot('expense'); await dlg.getByRole('button', { name: 'מחיקת ההוצאה' }).click(); await closed(); say('expense deleted', n(before) === n(await main()));
    await p.getByRole('button', { name: 'ביטול', exact: true }).click(); await p.waitForTimeout(150); say('and back', n(before) - n(await main()) === 40);
    await p.getByRole('button', { name: /איטום הגג/ }).click(); await shot('project'); await dlg.locator('.v-line', { hasText: 'חסר' }).first().click();
    await dlg.getByRole('button', { name: 'שמירת התשלום' }).click(); await dlg.getByText(/4,800 .* מתוך/).waitFor(); say('project payment', true);
    await p.keyboard.press('Escape'); await closed();
    // faults
    await tab('תקלות'); await wide('faults'); await shot('faults'); await p.getByRole('button', { name: 'תקלה חדשה' }).click(); await dlg.getByLabel('מה התקלה').fill('דלת כניסה'); await dlg.getByRole('button', { name: 'שמירה' }).click(); await closed();
    say('fault added', (await main()).includes('דלת כניסה'));
    // neighbours: updates, access, the neighbour's own view, a report with a remark
    await tab('שכנים'); await wide('neighbours'); await p.getByRole('button', { name: 'עדכון חדש' }).click(); await dlg.getByLabel('כותרת').fill('הפסקת מים'); await dlg.getByRole('button', { name: 'פרסום' }).click(); await closed(); await shot('neighbours');
    const as = t => p.getByRole('group', { name: 'תצוגה' }).getByRole('button', { name: t }).click();
    await as('שכן'); await p.getByText('הפסקת מים').waitFor(); await p.waitForTimeout(150); await wide('neighbour'); say('credit', (await main()).includes('Built by Moshe Cohen Shor')); await p.locator('.v-credit').scrollIntoViewIfNeeded(); await shot('credit'); say('way to Nestly for a neighbour', await p.getByRole('link', { name: /^by Nestly/ }).isVisible()); await shot('neighbour');
    const mine = await main(); say('neighbour sees only their own name', (mine.match(/משפחת/g) || []).length === 1 && !mine.includes('חייבים')); say('general state shown', /דירות בלי חוב\s*10 מתוך 12/.test(mine));
    await p.getByRole('button', { name: 'דיווח חדש' }).click(); await dlg.getByLabel('מה לא תקין').fill('מעקה רופף'); await dlg.getByLabel('פרטים').fill('בקומה 3'); await dlg.locator('input[type=file]').setInputFiles('public/icon-192.png'); await dlg.locator('.v-photo').waitFor(); await shot('report-photo'); await dlg.getByRole('button', { name: 'שליחה לוועד' }).click(); await closed(); say('told it was sent', (await p.locator('.v-toast').innerText()).includes('נשלח לוועד'));
    await p.getByRole('button', { name: /המעלית/ }).click(); await dlg.getByLabel('הערה חדשה').fill('שוב נתקעה'); await dlg.getByRole('button', { name: 'הוספת הערה' }).click(); await dlg.getByText('שוב נתקעה').waitFor(); await p.waitForTimeout(200); await shot('neighbour-fault'); await p.getByRole('button', { name: 'סגירה', exact: true }).click(); await closed();
    await p.getByRole('button', { name: 'דיווח על תשלום', exact: true }).click(); await shot('claim'); await dlg.getByRole('button', { name: 'שליחה לוועד' }).click(); await closed(); say('neighbour says paid', (await main()).includes('ממתין לאישור הוועד')); await shot('claimed'); await p.getByRole('button', { name: 'ביטול הדיווח' }).click(); await p.waitForTimeout(150); say('and can take it back', await p.getByRole('button', { name: 'דיווח על תשלום', exact: true }).count() === 1);
    await as('ועד'); say('new fault is signalled', /תקלות\s*, ממתינים:\s*2/.test(await p.getByRole('navigation').innerText()), JSON.stringify(await p.getByRole('navigation').innerText())); await tab('תקלות'); say('committee sees the report', /מעקה רופף\s*.*דירה 4.*הערה אחת/.test(await main())); 
    await p.getByRole('button', { name: /מעקה/ }).click(); say('and the remark', (await dlg.innerText()).includes('בקומה 3')); say('and the picture', await dlg.locator('.v-photo').count() === 1); await dlg.getByLabel(/^מצב/).selectOption('working'); await dlg.getByLabel(/^הערה חדשה/).fill('הוזמן מסגר'); await p.waitForTimeout(300); await shot('fault-edit'); await dlg.getByRole('button', { name: 'שמירת העדכון' }).click(); await closed(); say('status and remark in one save', /מעקה רופף\s*.*בטיפול.*2 הערות/.test(await main()), await main());
    await tab('הבניין'); await shot('manage'); await p.getByRole('button', { name: 'מה השכנים רואים' }).click(); await dlg.getByLabel(/קופת הוועד/).uncheck(); await dlg.getByLabel('המצב הכללי').selectOption('apartments'); await p.waitForTimeout(200); await shot('access');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); await as('שכן'); say('closed cash is hidden', !(await main()).includes('בקופת הוועד')); say('apartments without amounts', await p.locator('main .v-window').count() === 12 && !/₪/.test(await p.locator('main .v-floor').first().innerText())); await wide('neighbour house'); await p.locator('main .v-floor').first().scrollIntoViewIfNeeded(); await shot('neighbour-house'); await as('ועד');
    await p.getByRole('button', { name: 'מה השכנים רואים' }).click(); await dlg.getByLabel('המצב הכללי').selectOption('names'); await p.keyboard.press('Escape'); await closed(); await as('שכן'); const front = await p.getByRole('region', { name: 'הדירות בבניין' }).innerText(); say('names and amounts when opened', /דקל\s*250 ₪/.test(front) && /ברוש\s*שולם/.test(front)); await wide('names'); await p.locator('main .v-floor').first().scrollIntoViewIfNeeded(); await shot('neighbour-names'); await as('ועד');
    // phone directory: the committee sees all, a neighbour only who agreed
    await tab('שכנים'); await p.getByRole('button', { name: /אלפון דיירים/ }).click(); await p.waitForTimeout(250); await shot('directory'); say('directory: everyone', await dlg.locator('.v-directory > li').count() === 12 && (await dlg.innerText()).includes('חסר טלפון ל־2'));
    await dlg.getByRole('link', { name: /חיוג אל דירה 1,.*הבעל/ }).click(); say('demo does not dial', (await dlg.innerText()).includes('מספרים בדויים'));
    await dlg.getByRole('searchbox').fill('לימון'); say('search', await dlg.locator('.v-directory > li').count() === 1); await dlg.getByRole('button', { name: 'הוספת טלפון, דירה 8' }).click();
    await dlg.getByLabel('טלפון', { exact: true }).fill('050-12'); await dlg.getByRole('button', { name: 'שמירה' }).click(); say('short number refused', (await dlg.innerText()).includes('לא נראה תקין')); await shot('phone');
    await dlg.getByLabel('שם', { exact: true }).fill('משפחת לימוני'); await dlg.getByLabel('טלפון', { exact: true }).fill('050-000-0018'); await dlg.getByRole('button', { name: 'שמירה' }).click(); await dlg.getByText('חסר טלפון ל־1 מתוך 12').waitFor(); say('name edited in the directory', (await dlg.innerText()).includes('דירה 8, משפחת לימוני')); await p.keyboard.press('Escape'); await closed();
    await as('שכן'); await p.getByRole('button', { name: /אלפון דיירים/ }).click(); await p.waitForTimeout(250); const listed = await dlg.locator('.v-directory').innerText(); say('neighbour sees only who agreed', await dlg.locator('.v-directory > li').count() === 6 && !/דירה (3|7|8|10),|0099/.test(listed)); await shot('neighbour-directory');
    await dlg.getByRole('button', { name: 'שינוי או הוספת מספר' }).click(); await dlg.getByRole('switch').check(); await dlg.getByRole('button', { name: 'שמירה' }).click(); await dlg.getByText('מוצג לשכנים', { exact: true }).waitFor(); await p.keyboard.press('Escape'); await closed();
    await p.locator('.v-as select').selectOption('6'); await p.getByRole('button', { name: /אלפון דיירים/ }).click(); say('and then appears to others', /דירה 4,/.test(await dlg.locator('.v-directory').innerText())); await p.keyboard.press('Escape'); await closed(); await p.locator('.v-as select').selectOption('4'); await as('ועד');
    // messages both ways
    await tab('שכנים'); say('new message badge', (await p.getByRole('navigation').innerText()).includes('1')); await p.getByRole('button', { name: /דירה 4, .*ביום ראשון/ }).click(); await dlg.getByLabel('הודעה', { exact: true }).fill('בסדר גמור'); await dlg.getByRole('button', { name: 'שליחה' }).click(); await dlg.getByText('בסדר גמור').waitFor(); await p.waitForTimeout(150); await shot('thread'); await p.getByRole('button', { name: 'סגירה', exact: true }).click(); await closed(); say('badge cleared', !/\d/.test(await p.getByRole('navigation').getByRole('button', { name: 'שכנים' }).innerText()));
    await as('שכן'); say('neighbour gets it', (await main()).includes('הודעה חדשה')); await p.getByRole('button', { name: /הודעות עם הוועד/ }).click(); await dlg.getByText('בסדר גמור').waitFor(); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await closed(); say('then it is read', !(await main()).includes('הודעה חדשה'));
    await p.locator('.v-as select').selectOption('6'); say('another apartment does not see it', (await main()).includes('משפחת זית')); await p.getByRole('button', { name: /הודעות עם הוועד/ }).click(); say('its own box is empty', (await dlg.innerText()).includes('עוד אין הודעות')); await p.keyboard.press('Escape'); await closed(); await p.locator('.v-as select').selectOption('4');
    // hide everything
    await as('ועד'); await tab('שכנים'); await p.waitForTimeout(100); await shot('neighbours'); await wide('neighbours tab'); const master = async on => { await tab('הבניין'); await p.getByRole('button', { name: 'מה השכנים רואים' }).click(); await dlg.getByRole('switch', { name: /פתוחים לשכנים/ }).setChecked(on); await p.keyboard.press('Escape'); await closed(); }; await master(false); say('state is written on the row', (await main()).includes('הכול מוסתר')); await as('שכן'); say('hidden: no data', !/₪|תקלות|עדכונים/.test(await main())); await shot('hidden'); await as('ועד'); await master(true);
    await p.getByRole('button', { name: /משתמשים והרשאות/ }).click(); await p.waitForTimeout(200); await shot('users'); await dlg.getByLabel('הרשאה, דירה 4', { exact: true }).selectOption('blocked'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); await as('שכן'); say('no access, nothing shown', (await main()).includes('הגישה עוד לא פתוחה') && !(await main()).includes('הפסקת מים')); await as('ועד');
    // notice, report, import
    await tab('הבניין'); await wide('more'); await shot('more');
    await p.getByRole('button', { name: /לוח המודעות/ }).click(); await p.waitForTimeout(200); await shot('notice');
    say('notice without names', !(await dlg.locator('canvas').getAttribute('aria-label')).includes('משפחת'));
    if (!opts.isMobile) { const [f] = await Promise.all([p.waitForEvent('download'), dlg.getByRole('button', { name: 'שמירה או שיתוף' }).click()]); say('notice file', f.suggestedFilename().endsWith('.png')); }
    await dlg.getByLabel('פירוט').selectOption('yes'); await p.waitForTimeout(150); await dlg.locator('canvas').scrollIntoViewIfNeeded(); await shot('notice-names');
    await p.getByRole('button', { name: 'סגירה', exact: true }).click(); await closed();
    await p.getByRole('button', { name: /דוח חודשי/ }).click(); say('report without names', !(await dlg.locator('pre').innerText()).includes('משפחת')); await shot('report'); await p.keyboard.press('Escape'); await closed();
    say('one building only', !(await main()).includes('לבניין נוסף'));
    say('no page errors', !errs.length, errs.join('|')); say('nothing sent outside', !calls.length, [...new Set(calls)].join(' '));
    // the rest of the app still asks to sign in
    await p.waitForTimeout(400); await p.goto(BASE + '/finance'); await p.waitForTimeout(800); say('other pages still need sign-in', /התחבר|סיסמה|כניסה/.test(await p.locator('body').innerText()));
  } catch (e) { say('flow', false, e.message.split('\n').slice(0, 3).join(' ')); await shot('error'); }
  await ctx.close(); return out;
}
(async () => {
  const b = await chromium.launch();
  const all = await Promise.all([run(b, 'phone', devices['iPhone 14']), run(b, 'dark', { ...devices['iPhone SE'], colorScheme: 'dark' }), run(b, 'desktop', { viewport: { width: 1366, height: 900 } })]);
  all.flat().forEach(r => ok(...r)); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
