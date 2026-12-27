# מפת קוד — Nestly (לקריאה במקום לסרוק את הקוד)

כלל: קודם הקובץ הזה ו־`SESSION_SUMMARY.md`. פותחים רק את הקבצים שהמשימה נוגעת בהם, ורק את הקטע הרלוונטי (grep / טווח שורות). אחרי כל שינוי מבני — לעדכן כאן שורה אחת.

## מסכים (`src/components/simple/`)
| מסך | קובץ | מה בו |
|---|---|---|
| בית | `HomeScreen.tsx` | צעד פתיחה אחד, קניות קומפקטי, כרטיס כספים כהה (`h-money`) עם סריקה/הוצאה, ״השבוע״ (משימות, `useTaskToggle`) |
| קניות | `ShoppingScreen.tsx` | `ListView` (רשימה, צפי מחיר, ״כמה יצא?״ = `PaidPrompt` על מוצרים `settled!=true` מ־3 ימים), `RegularsView` (״הקבועים שלנו״, `SwipeRow`, ביטול 6 שנ׳, ״לא נקנו מזמן״) |
| כספים | `MoneyScreen.tsx` | סדר: חודש → כרטיס כהה (+`BudgetMini`) → הוספת הוצאה / סריקת קבלה, הוספת הכנסה / מהגלריה → ארבע כניסות `Entries` (תנועות · קבלות · טיולים · יתרות וחובות לפי הרשאת wealth) → `ActiveTripLink` (שם הטיול → `/trips?id=`) → פס ״תכנון״ (`PLANNING`: תקציב חודשי, תשלומים קבועים, תקציב לאירוע, מעשרות והפרשות; פותחים טופס דרך `planEvents.ts` — `requestPlan` / `usePlanRequest`, הכרטיסים מאזינים) → `MonthSummary` → ״תנועות אחרונות״ (5, ״לכל התנועות״ מרחיב; בתחתית ייבוא תדפיס וייצוא) → ״הקבלות שלנו״ (`#receipts`) → ״תכנון וניהול · פירוט״ (מקופל: `FixedCard`, `BudgetCard`, `SetAsideCard`) + גיליון קבלה, גיליון תנועה |
| משימות | `TasksScreen.tsx` | קבוצות לפי תאריך, `useTaskToggle` |
| טיולים | `TripsScreen.tsx` + `trips.ts` | `/trips`, `?id=`; `useTrips`, `tripSummary`, `guessTripCategory(category,title)` |
| וועד בית השניים 16 (/216) | `src/components/vaad/*` + `src/lib/vaad/*` | `/216` (גם `/vaad` מפנה לשם), בלי התחברות (`FamilyGate` מדלג), נתונים בדויים בזיכרון (`demo.ts`), או בניין אמיתי לקריאה בקישור עם קוד סודי (`pageBackend.ts` + טבלת `vaad_previews`), או בניין אמיתי שנשמר, בקישור אישי לדירה `#d=` (`linkBackend.ts`; ההרשאות נאכפות ב־`supabase/migrations/20261222000003_vaad_links.sql`, מופעל בייצור; בדיקות: `e2e/vaad-db.sh`, `sql.test.ts`, `e2e/vaad-live.js`), לא מופיע בתפריט; חישובים ב־`model.ts`, טקסטים ב־`texts.ts`, CSS בקידומת `v-` |
| מעטפת | `SimpleShell.tsx`, `QuickAdd.tsx` (פלוס: `MoneyForm` עם `category?`, `TaskForm`), `ui.tsx` (`Sheet`, `Chips`, `Empty`, `CheckCircle`), `icons.tsx` (`Icon`) |

## לוגיקה ונתונים
| נושא | קובץ | עיקר |
|---|---|---|
| hooks ונתונים | `data.ts` | `mutate` (מחזיר boolean), `useMoney` (add/remove/setCategory/update), `addExpenseNow`, `useShopping` (+`settle`), `useRegulars`, `useTasks`, `useReceipts`, `archiveReceipt`, `isSavedOnDevice`, `settleBoughtItems`, `EXPENSE_CATEGORIES` (כולל ״צדקה״, ״טיולים״), `categoryLabel` |
| סריקת קבלה | `ScanReceipt.tsx` | שלבים: collect→reading→review→saving→saved/saveError; `savedRef` מונע כפילות; צילום דרך `receiptPhotos.ts`; `flushFamilySync`; `plausibleReceiptDate`; props `tripId`, `onSaved` |
| צילומי קבלות | `receiptPhotos.ts` | משפחה: bucket פרטי `receipt-photos/<familyId>/<receiptId>-n.jpg`; בלי משפחה: IndexedDB `local:` |
| ניחוש קטגוריה | `categoryGuess.ts` | `guessExpenseCategory(title, history)` (= `familyCategory` ?? `keywordCategory`), `refineImportedCategory` (ייבוא תדפיס), `splitAmountLine("דלק 120")`, `paymentFromTask`, `guessIncomeCategory` (החזר/זיכוי) |
| ״כמה יצא/שולם?״ | `PaidPrompt.tsx`, `taskPayment.tsx` (`useTaskToggle`) |
| להפריש | `setAside.ts`, `SetAsideCard.tsx` | מעשרות (`maaserStatus`), יעדים לחגים/שמחות (`goalStatus`, `nextHebrewDate`, `lastYearExtra`), `HOLIDAYS` |
| סכומים (מקום אחד) | `moneyMath.ts` | `moneyTotals`, `spendingCategory`, `spendingAmount`: החזר (״החזר״ + `refundOf`) מוריד מהקטגוריה ולא נספר כהכנסה/מעשרות; בלי `refundOf` = הכנסה. בשימוש בבית, כספים, תקציב, סיכום חודש, מעשרות |
| תשלומים | `installments.ts` + `InstallmentsPicker.tsx` | קנייה ב־N תשלומים = N הוצאות חודשיות עם `installment {group,index,count,total}`; נבנה רק ב־`toTransactions` (data.ts, משותף לידני/קבלה/תדפיס); `findExisting` מזהה תשלום בתדפיס (״2 מתוך 6״) או קנייה שנרשמה שלמה; מחיקה מוחקת את כל הקבוצה (לא `statement:`) |
| תשלומים קבועים | `fixedPayments.ts` + `FixedCard.tsx` (`FixedAutopay` ב־SimpleShell) | ״יורד לבד״ ⇐ הוצאה `fixed-<id>-<YYYY-MM>` ביום שלה; ״משלמים בעצמנו״ ⇐ משימה ״לשלם …״ (אותו id) 3 ימים לפני, וסימון ⇐ `PaidPrompt` עם הסכום הרגיל (`fixedOfTask` ב־taskPayment). `lastMonth` מונע יצירה חוזרת (גם אחרי מחיקה); חדש שיומו עבר ⇐ מתחיל בפעם הבאה |
| דוח Excel | `moneyReport.ts` (`buildReport`, `downloadReport` — write-excel-file, שיתוף בטלפון/הורדה במחשב, שם קובץ לטיני) + `ReportButton.tsx` (שורה אחרי ״טיולים״) | גיליון ״סיכום״ (+ לפי חודש בשנה) וגיליון ״תנועות״; סכומים מ־`moneyMath` |
| מטבע חוץ | `currency.ts` (`useRates`, `formatForeign`, `toShekels`) + `CurrencyChoice.tsx` (`useCurrencyChoice`, `CurrencyChips`, `RateLine`); פונקציית שרת `exchange-rates` (בנק ישראל, גיבוי ECB) | `amount` תמיד בשקלים, `foreign {currency, amount, rate}` לצידו; `Trip.currency`; `ScannedReceipt.currency`; בשימוש ב־MoneyForm, TripExpenseForm, ScanReceipt (prop `currency`) |
| תקציב / סיכום | `budget.ts`+`BudgetCard.tsx`; `monthSummary.ts`+`MonthSummary.tsx` (`businessKey`, `groupByBusiness`) |
| תדפיסים | `statementImport.ts` (`findExisting`, `findMatchingExpense`, `isCardTotal`), `ImportStatement.tsx` |
| סנכרון | `src/lib/familySync/syncEngine.ts` | shadow לכל מפתח; אין דחיפה לפני קריאה ראשונה (`pulled`); ריק שלא סונכרן לא נדחף; `flushFamilySync`, `getSyncedFamilyId` |
| הצפנה מקצה לקצה | `src/lib/e2ee/crypto.ts` (AES-GCM, עטיפה ECDH, קוד שחזור, מעטפה `{nestly_enc}`, קבצים `NENC1`), `src/lib/e2ee/familyKeys.ts` (מצב `loadE2EE`, `keyMode` plain/dual/encrypted, `encodeValue/decodeValue`, `encryptPhoto`, הפעלה/אישור מכשיר/שחזור/ביטול/מעבר), `EncryptionSheet.tsx` (תפריט ← הצפנה, `EncryptionNotice`). syncEngine מפענח/מצפין לפי `keyMode`. פיילוט: טבלת `e2ee_pilot`. הסבר מלא: `docs/E2EE.md` |
| ברוכים הבאים | `Welcome.tsx` (`shouldWelcome`, dialog; אומר ״מוצפן מקצה לקצה״ רק כשהמשפחה באמת במצב done) — ב־SimpleShell לפני הסיור |
| סריקה: שליחה ושלבים | `scanTransport.ts` (`sendForReading` ב־XHR עם התקדמות: send/read, נתקע 20ש׳, קריאה 58ש׳; `withLimit`; `reportScanFailure` → טבלת `client_failures` בלי תוכן). בדיקה: `e2e/scan-slow.js` (בנייה רגילה, E2EE_PW) |
| הזמנה עונתית (חנוכה) | `SeasonPromo.tsx` (`shouldShowPromo`, `chanukahLights`; עיצוב `.s-chanukah*` בסוף simple.css) — ב־SimpleShell אחרי ברוכים הבאים |
| מפתחות | `src/lib/storageKeys.ts` + `userScopedStorageKeys` ב־`src/utils/storage.ts` (חובה בשניהם) |
| עברית | `src/utils/hebrewDate.ts` (`formatHebrewDate`) |

## מפתחות אחסון (finance = הרשאת כספים ב־RLS)
`beit-cohen-shor-finance-transactions`, `-budget`, `-trips`, `-setaside`, `-fixed`, `nestly-receipts`, `beit-cohen-shor-shopping-items`, `nestly-shopping-regulars`, `beit-cohen-shor-family-tasks`, `nestly-wealth`, `nestly-loans`.
`nestly-wealth` ו־`nestly-loans` (יומן הלוואות, `/loans`, `LoansScreen.tsx` + `loans.ts`) תחת הרשאת wealth, מוסתרים מחברים כברירת מחדל.

## CSS
הכול ב־`src/app/simple.css` (משתנים `--s-*` בראש הקובץ; חדש — מוסיפים בסוף עם הערה). בית: `h-*`. לא להריץ prettier על קבצים שלמים.

## בדיקה זולה
- `npx tsc --noEmit -p . && npx eslint src/components/simple && npx vitest run | grep Tests`
- תצוגה + תסריטים: `e2e/README.md`. להדפיס רק סיכום: `node e2e/<x>.js 2>&1 | grep -E "^==|errors"`. בשינוי מקומי — רק התסריט הרלוונטי; לפני פרסום — כולם.
- `src/components/simple/productMatch.ts` — התאמת פריט ברשימה למוצר קבוע עם מחיר (מילים דומות), ופירוק מחיר שנדבק לשם מוצר בקבלה.
- `src/components/simple/SyncBadge.tsx` — חיווי "נשמר במכשיר" מול "נשלח למשפחה" (מנוי ל־syncEngine).
- `src/lib/peekMode.ts` + `src/components/simple/PeekBanner.tsx` — הצצה ציבורית עם משפחה בדויה, בלשונית בלבד.
- `src/components/simple/GuideVideo.tsx` — סרטון ההדרכה (גיליון אחד במעטפת, אירוע `nestly:guide`, דגל `nestly-guide-try`); קבצים ב־`public/guide/`; צילום: `e2e/record-guide.js`.

| יתרות וחובות | `BalancesScreen.tsx` (נתיב `/wealth`; `/loans` מפנה אליו), `balances.ts` (`summarizeBalances`: חישוב אחד לשלושת הסכומים), `WealthCard.tsx` (הכניסה) | למעלה: מה יש לנו / חייבים לנו / אנחנו חייבים. חשבונות וחסכונות; הלוואות וחובות = שורה לכל אדם/גוף ממקורות: יומן (`loans.ts`, אשף `Wizard` מ־`LoansScreen.tsx`), חובות פרטיים ישנים (`wealth.ts` `Debt`), הלוואות בנק (`Loan`, עם `payments` להיסטוריית החזרים). `Debt.dup` = החלטה על כפילות אפשרית. טפסים מיוצאים מ־`WealthScreen.tsx` (`AssetForm`, `LoanForm`, `DebtForm`, `PaymentForm`); `WealthScreen` עצמו לא בשימוש עוד |

## מסמכי טיול
- `src/components/simple/ReceiptView.tsx`: צפייה בקבלה (כל הצילומים, PDF, מעבר בין קבלות) ושורת קבלה; משמש את הכספים ואת הטיול. קבלות הטיול: `tripReceipts` ב־`trips.ts`.
- `src/components/simple/TripCheck.tsx`: מה חסר בטיול (הוצאות מתאריכי הטיול שלא שויכו, כרטיס של נוסע שני בלי הוצאה) ושיוך. הוספה וסריקה בזמן טיול משויכות אליו כברירת מחדל (`tripOn`).
- קבלות של טיול מופיעות רק בטיול (`generalReceipts`), והוצאות של טיול בחשבון נפרד לא מופיעות בתנועות החודש.
- `src/components/simple/receiptIdentity.ts`: האם זו קבלה שכבר צולמה (מספר קבלה, שעה, תאריך, חנות, סכום): `same` / `maybe`. אותה קבלה מעדכנת את הקיימת ולא נרשמת שוב.
- `src/components/simple/LostPhotos.tsx`: צילומים שנשמרו בלי קבלה, והחזרתם.
- `src/components/simple/samePayment.ts`: זיהוי אותו מחיר במטבעות שונים (כרטיס שנקלט בדולר ובזלוטי) והבדיקה במסך הטיול.
- `src/components/simple/TripDocs.tsx` (הוספה, בדיקה, צפייה) + `tripDocs.ts` (אזורי זמן, משך טיסה, תזכורות, שמירה). המסמכים נשמרים ב־`Trip.docs`; המקור ב־`receipt-photos` בשם `trip-<id>-n`.
- הקריאה: `scan-receipt` עם `mode: "travel"`. שעות מחושבות בקוד, לא ב־AI. תזכורות הן משימות רגילות, עם `timeZone` כשהשעה לפי חו״ל (`send-reminders`).
- בדיקות: `tripDocs.test.ts`, `e2e/trip-docs.js`.
