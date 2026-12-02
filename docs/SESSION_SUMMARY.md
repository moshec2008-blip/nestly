# סיכום שיחת עבודה — Nestly (מעודכן 2 בדצמבר 2026)

קובץ זה נועד להמשך עבודה בלי לקרוא את כל השיחה. קרא אותו לפני שממשיכים.

## הפרויקט בקצרה
- Nestly: אפליקציית בית משפחתית, עברית בלבד, RTL, PWA. Next.js 16 (App Router) + TS + Tailwind 4 + React compiler, vitest.
- חי: https://nestly-nu.vercel.app · ריפו `moshec2008-blip/nestly` · ענף עבודה `redesign/simple-screens` (זהה ל־main).
- Supabase project `zrbfjhhvxtbjqmcpcwyx`: Auth (Google + אימייל/סיסמה), טבלאות `family_state` (family_id,key,value jsonb) ו־`family_members` (permissions jsonb), RLS דרך `nestly_private.nestly_access` / `nestly_key_module` (מפתח `beit-cohen-shor-finance%` ⇐ מודול finance; `nestly-wealth` ⇐ wealth, מוסתר כברירת מחדל).
- Edge functions: `scan-receipt`, `import-statement`, `send-reminders` (Gemini, מהקל לכבד).
- סנכרון: מפתחות localStorage מ־`src/lib/storageKeys.ts` משתקפים ל־family_state. מפתח חדש חייב להופיע גם ב־`userScopedStorageKeys` ב־`src/utils/storage.ts` (יש בדיקה).

## איך עובדים כאן (חשוב)
- תצוגה מקומית: `NEXT_PUBLIC_NESTLY_PREVIEW=1 npx next build && npx next start -p 3100`; לפני start חדש — `pkill -f "next start"; pkill -f next-server` (אחרת שרת ישן מגיש קבצים חסרים).
- localStorage בתצוגה: `nestly-active-user-scope=preview`, מפתחות `nestly:preview:<key>`, `nestly-tour-<screen>=done`, `nestly-preview-family-size`.
- הדפדפן חסום ל־supabase.co ⇒ לדמות ב־Playwright עם `ctx.route`. axe ב־scratchpad `a11y/node_modules/axe-core`.
- פרסום: `git fetch origin main && git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main` (+ push לענף, ואז `git update-ref refs/remotes/origin/redesign/simple-screens HEAD`). אימות: `gh api repos/moshec2008-blip/nestly/commits/<sha>/status --jq .state` = success, ואז לחפש מחלקת CSS חדשה בקבצי ה־CSS החיים (עם `?v=$RANDOM`).
- לא לנסות שוב: force-push, PATCH ל־mailer_autoconfirm (נדחו).
- פרסום עולה קרדיטים ⇒ לאגד שינויים. המשתמש נתן סמכות להחליט ולפרסם.
- סיום כל משימה: דיווח קצר בעברית — מה הוחלט, מה יושם, מה נבדק בפועל (אייפון 390 + מחשב 1366, מה רואים לפני גלילה, axe).
- סגנון: עברית פשוטה, בלי אימוג׳י מיותרים, בלי סודות בצ׳אט, בלי פרטים אישיים לשירותים חיצוניים. תמונות: בלי נשים/בנות מעל גיל 6.

## מה נבנה ופורסם (לפי סדר)
1. נגישות + ייבוא תדפיס בנק/אשראי (Excel/CSV/PDF/צילום) עם סקירה, זיהוי כפילויות (`findExisting`: אותו סכום, ±3 ימים) וזיהוי חיוב כרטיס אשראי (`isCardTotal`).
2. מסך כניסה: משפט ערך, "המשך עם Google", מעבר ברור לחשבון חדש, שכחתי סיסמה ליד השדה. גרירת קבצים במחשב (`FileDrop`).
3. חוויה פנימית: הזמנת בן משפחה ב־WhatsApp, סיורים לא חוסמים שאפשר להפעיל מחדש מהתפריט, קבלה ⇒ ״הקבועים שלנו״.
4. ״התמונה המלאה״ (`/wealth`): יתרות, נכסים, הלוואות עם החזר חודשי אוטומטי כהוצאה, חובות פרטיים. הרשאה נפרדת, מוסתר כברירת מחדל.
5. מסך בית רגוע (commit 2d70c17): ״מתחילים יחד״ מציג רק צעדים פתוחים בשורות קצרות (נעלם כשאין); כרטיס קניות קומפקטי עם ״לרשימה המלאה ‹״ בכותרת ורמז פסיק רק בזמן הקלדה (`AddBar` prop `hint`); כרטיס כספים כהה קומפקטי מתחת לקניות עם ״📷 סריקת קבלה״ ו״− הוצאה״. כשאין הכנסה: ״יצא החודש״ במקום ״חריגה״.
6. כפילות קבלה↔הוצאה קיימת (329b1fd): `findMatchingExpense` ב־`statementImport.ts`; בסקירת קבלה תיבה ״נראה שההוצאה הזו כבר רשומה״ ⇒ ברירת מחדל לצרף את הקבלה להוצאה הקיימת (`expenseId` = ההוצאה הקיימת), או ״קנייה אחרת״.
7. תקציב חודשי (f78bce1): `budget.ts` + `BudgetCard.tsx`, מפתח `beit-cohen-shor-finance-budget` (מודול finance, בלי מיגרציה). סכום אחד לכל ההוצאות, חל על כל חודש, הצעה לפי החודש הקודם, עריכה/הסרה, ״נשארו X בתקציב · עוד N ימים״ / ״חרגנו ב־X״. בית לא השתנה.

8. סיכום חודשי + ניקוי קבועים:
   - `MonthSummary.tsx` + `monthSummary.ts`: כרטיס ״סיכום החודש״ (במקום ״לאן הלך הכסף״) — סך הוצאות, כל הקטגוריות כעמודות אופקיות לחיצות (סכום + אחוז); גיליון קטגוריה עם קיבוץ לפי עסק (`businessKey` מתעלם ממספרי סניף) ורשימת ההוצאות; לחיצה על הוצאה פותחת את גיליון התנועה, ובסגירה חוזרים לגיליון הקטגוריה.
   - גיליון תנועה: בחירת קטגוריה (`useMoney().setCategory`), מקור (מתדפיס/מקבלה), ״סיום״ ו״מחיקה״.
   - `categoryLabel()` ב־data.ts: הערך השמור נשאר ״רכב״, התצוגה ״רכב ותחבורה״. ההנחיות ב־scan-receipt (v7) ו־import-statement (v3) מכוונות תחבורה ציבורית/רב־קו/מוניות לרכב.
   - ״הקבועים שלנו״: `SwipeRow.tsx` — החלקה לשני הכיוונים חושפת פח; הקשה על שורה פתוחה סוגרת; החלקה לא נחשבת הקשה. אחרי מחיקה (גם במצב עריכה) הודעת ״ביטול״ ל־6 שניות (`restoreRegular`). מוצר שנקנה בעבר ולא נקנה 60 יום (`isNotBoughtLately`) עובר לחלק מקופל ״לא נקנו מזמן״ (לא בזמן חיפוש, לא אם הוא ברשימה).

## מבנה קוד רלוונטי
- `src/components/simple/`: `HomeScreen`, `MoneyScreen` (כרטיס כהה, BudgetCard, כפתורים, WealthCard, MonthSummary, רשימת תנועות לפי יום, גיליון תנועה עם קטגוריה), `ScanReceipt`, `ImportStatement`, `statementImport.ts`, `data.ts` (`EXPENSE_CATEGORIES`: סופר, חשבונות, דירה, הלוואות, רכב, בריאות, ילדים, ביגוד, מתנות, אחר; `useRegulars`), `ShoppingScreen` (״הקבועים שלנו״ עם מצב עריכה ⇒ ״הסרה״), `SimpleShell`, `Tour`, `family.ts`, `wealth.ts`, `budget.ts`.
- בדיקות: 105 עוברות (`npx vitest run`).

## פתוח / הבא בתור
- אין משימה פתוחה שאושרה.
- נדחה בכוונה: תקציב לפי קטגוריות, התראות תקציב, תקציב בבית, תתי־קטגוריות קבועות, למידת סיווג לפי עסק (״לסווג תמיד את פז כרכב?״), השוואה לחודש הקודם.
- מקרים שוליים לא מטופלים: קנייה בתשלומים (קבלה מול כמה חיובים), החזר מחנות נספר כהכנסה ולא מקטין הוצאה, כפילויות ישנות מלפני התיקון (נמחקות ידנית).

## חוות דעת שניתנו (רקע)
- סיכום חודשי: להרחיב את ״לאן הלך הכסף״ הקיים (כל הקטגוריות, עמודות אופקיות ממוינות עם סכום ואחוז), כל שורה לחיצה ⇒ גיליון קטגוריה עם עסקאות מקובצות לפי שם עסק; תקציב (אם יש) בראש. תיקון סיווג: להוסיף לגיליון התנועה בחירת קטגוריה. תתי־קטגוריות — לא בגרסה הראשונה. החישוב משתמש באותן תנועות, כך שהגנות הכפילות הקיימות חלות. אולי לשנות ״רכב״ ל״רכב ותחבורה״.
- החלקה: כן, בנוסף לכפתור עריכה; עם ״ביטול״ אחרי מחיקה; כיוון לפי RTL; ובנוסף להסתיר אוטומטית מוצרים עונתיים שלא נקנו זמן רב.
