# העברת שיחה — מצב נוכחי (לקרוא ראשון, יחד עם SESSION_SUMMARY.md ו-CODE_MAP.md)

## כללי עבודה קבועים
- עונים רק בעברית. בלי פסיקת הלכה. לא מזכירים את כללי ההעדפות.
- לא מבקשים סודות בצ'אט. סיסמת בדיקות E2EE אינה בשיחה זו: מי שצריך `e2ee.js` יבקש בקשת credential.
- אין לגעת בנתוני המשפחה האמיתית (0c4073eb-…) בלי אישור. משפחות בדיקה: 898514ca-…, a2d1d95c-….
- אין force-push ואין PATCH ל-mailer_autoconfirm (נדחו). אין לנסות שוב.
- פרומפט תמונות: בלי נשים/בנות מעל גיל 6. פלטה: קרם, כחול כהה #1f2340, זהב.
- טרייילר בקומיט: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` + `Claude-Session: <session url>`. בלי שם מודל בקוד.
- פרסום: `git add -A && git commit && git fetch origin main && git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main`, אחר כך בדיקת סטטוס Vercel ובדיקה חיה (https://nestly-nu.vercel.app).
- GitHub GraphQL חסום; REST בלבד.
- **סרטון ההדרכה (e2e/record-guide.js, public/guide/scan-receipt.mp4) — לצלם מחדש רק בסוף, אחרי כל התיקונים.**
- חיסכון בטוקנים: קריאה ממוקדת בלבד, בלי סריקת קוד מלאה.

## טכני
- בדיקות: `NEXT_PUBLIC_NESTLY_PREVIEW=1 npm run build` ל-e2e רגיל; build רגיל ל-peek/guide/e2ee/scan-slow. שרת: `npx next start -p 3100` (מת בין צעדים). Playwright: NODE_PATH=/opt/node22/lib/node_modules.
- אחרי בדיקות: `git checkout receipt-photo.png`.
- ESLint אוסר setState ב-effect (להשתמש ב-setTimeout 0) וגישה ל-ref בזמן render. Sheet דורש `key` לכל סוג תוכן.

## מצב נוכחי (13.12)
- סעיפים 1–2 של הביקורת הקודמת ב־main (909cb31). בענף `claude/wip-review-round-1`, **לא ב־main**: גיבוי עם תצוגה מקדימה ומיזוג, עריכה/מחיקה של קבלה (e9dd9e5), ותיקוני שלמות נתונים — הלוואות, הקלדת סכומים, שחזור מול סנכרון (SESSION_SUMMARY פריטים 49–56; סבב 10 = בדיקת גרסה ב־family_state לפי פריטים 51 ו־56; בפריט 51 תוכנית בדיקת הגרסה ל־family_state, שלא יושמה; בפריט 52 מה נדרש לבדיקה חיה).
- שחזור גיבוי במשפחה מחוברת כבוי בכוונה (`FAMILY_RESTORE_ENABLED` ב־`SettingsManager.tsx`) — להפעיל רק אחרי בדיקה חיה על משפחת בדיקה.
- לא לפרסם ל־main בלי אישור המשתמש. main ב־7ac94f0 (תאריכי הלוואות) — מיזוג נקי, לשמור על השינוי.
- פתוח: בדיקה מול Supabase חי של שחזור במשפחה מחוברת (משפחת בדיקה בלבד); גרסה לכל שורה ב־family_state כדי לסגור דריסה בין קריאה לשליחה; `peek.js` על build רגיל; סרטון ההדרכה בסוף.

## משימה נוכחית (ביקורת GPT, סעיפים 1–5)
### בוצע (נבדק מקומית, ראו קומיט בענף זה)
1. **תקלות/503**: `public/sw.js` (v7) מציג עותק שמור + באנר "ייתכן שאינו מעודכן", או עמוד שגיאה ידידותי עם "נסו שוב"; `/api` ו-`/login` לא נשמרים. `OfflineSupport.tsx` מציג את הבאנר. בדיקה: `e2e/outage.js` (11/11). ניטור: `.github/workflows/uptime.yml` (לא נבדקה התראה בפועל; דחיפת workflow אולי תידחה). תיעוד: `docs/DEPLOYMENT.md` (שחזור גרסה, לא תורגל), `docs/MONITORING.md`.
2. **פוקוס וסכומים**: קישורי "תנועות"/"קבלות" מעבירים פוקוס לכותרת; `formatMoneyExact` (₪24.50) בפירוט והרשימות, סיכום חודשי נשאר מעוגל. בדיקה: `e2e/exact-amounts.js`.
3. **גיבוי (חלקי)**: `restoreBackup` ב-`src/lib/dataBackup.ts` הפך לאטומי (ערכים קודמים נשמרים וחוזרים בכשל) + טסט vitest. עדיין פתוח: ראו להלן.

### בבדיקה בזמן ההעברה
חבילת הרגרסיה המלאה (runall.sh, 26 קבצי e2e) רצה; עד ההעברה עברו nav, nav-scan. **להריץ מחדש** לפני דחיפה ל-main: tsc, eslint, vitest, ואת רשימת הבדיקות: nav nav-scan flow trips setaside setaside-lines fixed import report refund balances receipt-open receipt-fix edit-tx review2 scan-retry scan-retake currency installments promo paid trip-import review money-layout exact-amounts; ועוד peek.js על build רגיל.

### פתוח
- **סעיף 3**: הגיבוי הוא dump של localStorage של ה-scope הפעיל בלבד, ללא הצפנה, ללא תצוגה מקדימה, ללא תמונות קבלות (נשמרות ב-bucket `receipt-photos` ב-Supabase) וללא מצב E2EE; שחזור דורס מפתחות שלמים (אין מיזוג/מניעת כפילויות). נתיב UI: `SettingsManager.tsx` (`exportBackup`, `handleRestoreFile`, שורות ~795–882). לעשות: טקסט בעברית פשוטה מה מסונכרן/מה בקובץ/מתי נוצר; תצוגה מקדימה לפני שחזור; מצב "הוסף חסרים בלבד" עם מניעת כפילויות לפי id; לבדוק איך נתונים משוחזרים מסתנכרנים (נכתבים ישירות ל-localStorage ולא דרך mutate); לתעד במדויק מה שוחזר בבדיקה על משפחת בדיקה. הצפנת קובץ — לבדוק היתכנות לפני הרחבה, אחרת לתעד כפער.
- **סעיף 4**: למפות עריכה/מחיקה לרשומה בודדת: קבלות, תנועות, שורות מיובאות, הלוואות/החזרים, תשלומים קבועים, טיולים, קניות, משימות. פער ידוע: גיליון פרטי קבלה (`openReceipt` ב-`MoneyScreen.tsx`) הוא לקריאה בלבד — להוסיף עריכה/מחיקה עם הסבר מה קורה להוצאה המקושרת. קודם פערים שמשפיעים על סכומים או מכריחים למחוק יותר מהמתוכנן.
- **סעיף 5 (התאמה אישית)**: לקרוא `src/lib/personalization.ts`, `appPreferences.ts`, `docs/PERSONALIZATION.md`, `USER_PREFERENCES.md`; להחליט אם יש מקום (קיצורים מוצמדים/בחירת כרטיסי בית) — הגרסה הקטנה ביותר, אישי או משפחתי, חזרה לברירת מחדל — או לכתוב למה מוקדם מדי.
- בסוף: עדכון `docs/SESSION_SUMMARY.md` (פריט 48+) ו-`docs/CODE_MAP.md`; דוח סופי בעברית: מה השתנה, מה נבדק בפועל, מה פתוח.
- ישנים: החזר ידני על הלוואת בנק לא נרשם כהוצאה (דורש החלטה); תצוגת "יתרות וחובות" בלי הרשאה לא נבדקה; לא נבדק על מכשיר אמיתי; ברירת המחדל של `WealthScreen` קוד מת; כשל "stalled while reading" ב-scan-slow קיים מראש.
