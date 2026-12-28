/**
 * The photos of the kitchen cupboard, in public/shopping/<name>.webp. They show next to a product once it is
 * bought; a product with no photo works just as well. To add one: save the file and add the name here.
 */
const PHOTOS = new Set(["tomato", "cucumber", "bread", "milk", "eggs"]);

/** Which photo suits a product, by words in its name. The first match wins, so the specific ones come first; "=" is a whole word. */
const PRODUCTS: Array<[string[], string]> = [
  [["פירורי לחם"], "bag"],
  [["פלפל שחור", "תבלין", "פפריקה", "כמון", "כורכום", "קינמון", "=מלח", "אבקת מרק"], "jar"],
  [["שקיות אשפה", "שקיות", "נייר כסף", "נייר אפייה", "ניילון"], "box"],
  [["נייר טואלט", "מגבות נייר", "נייר סופג"], "paper"],
  [["סבון כלים"], "soap"],
  [["כביסה", "אקונומיקה", "=נוזל", "מנקה", "ניקוי"], "jug"],
  [["ספוג", "סקוטש", "מטליות"], "sponge"],
  [["משחת שיניים", "קרם", "משחה"], "tube"],
  [["חיתול", "מגבונים", "תחבושות"], "pack"],
  [["שמפו", "מרכך שיער", "סבון", "דאודורנט", "גילוח"], "soap"],
  [["עגבניות מרוסקות", "רסק", "שימור", "טונה", "תירס", "חמוצים", "זיתים", "מלפפון חמוץ", "מלפפונים חמוצים"], "can"],
  [["תפוח אדמה", "תפוחי אדמה", "בטטה", "תפו״א", "תפוא"], "potato"],
  [["עגבני"], "tomato"],
  [["מלפפו"], "cucumber"],
  [["=בצל", "בצלים", "=שום"], "onion"],
  [["=גזר"], "carrot"],
  [["פלפל", "חציל"], "pepper"],
  [["לימון", "אשכולית"], "citrus"],
  [["תפוז", "קלמנטינ", "מנדרינ", "אפרסק", "מנגו"], "citrus"],
  [["בננ"], "banana"],
  [["תפוח", "אגס", "שזיף", "פירות"], "apple"],
  [["חסה", "כרוב", "פטרוזיליה", "כוסברה", "שמיר", "נענע", "תרד", "אבוקדו", "ירקות"], "greens"],
  [["חלה", "חלות", "קרואסון"], "challah"],
  [["פית", "טורטיי", "לאפ"], "pita"],
  [["לחם"], "bread"],
  [["לחמני", "באגט", "בייגל", "טוסט"], "rolls"],
  [["עוגת", "עוגה", "עוגות", "מאפה", "בורקס"], "cake"],
  [["גלידה"], "cup"],
  [["גבינה צהובה", "צפתית", "בולגרית", "מוצרלה", "=גבינה", "גבינות"], "cheese"],
  [["יוגורט", "קוטג", "שמנת", "מעדן", "לאבנה", "פודינג", "אשל", "גבינה לבנה", "גבינ", "חומוס", "טחינה", "טחינת"], "cup"],
  [["חמאה", "מרגרינה"], "butter"],
  [["ביצ"], "eggs"],
  [["שוקולד", "=קקאו"], "chocolate"],
  [["חלב"], "milk"],
  [["נקניק", "המבורגר", "קבב", "בשר", "כבד", "סטייק"], "meat"],
  [["עוף", "פרגית", "כרעיים", "שניצל", "הודו", "חזה"], "poultry"],
  [["=דג", "דגים", "סלמון", "אמנון", "=דניס"], "fish"],
  [["פסטה", "ספגטי", "פתיתים", "אטריות", "קוסקוס"], "box"],
  [["קורנפלקס", "דגני", "גרנולה", "שיבולת"], "box"],
  [["אורז", "עדשים", "שעועית", "גרגירי"], "bag"],
  [["קמח", "סוכר"], "bag"],
  [["במבה", "ביסלי", "חטיף", "צ'יפס", "ציפס", "פופקורן", "קרקר"], "bag"],
  [["עוגיות", "וופל", "=תה", "תה ירוק", "תיון"], "box"],
  [["קפה"], "jar"],
  [["דבש"], "jar"],
  [["ריבה", "ממרח"], "jar"],
  [["=שמן", "שמן זית", "=חומץ"], "bottle"],
  [["קטשופ", "מיונז", "רוטב", "חרדל"], "bottle"],
  [["=יין", "מיץ ענבים", "תירוש"], "bottle"],
  [["מיץ", "פריגת"], "juice"],
  [["=מים", "סודה"], "bottle"],
  [["קולה", "בירה", "משקה"], "bottle"],
];

function matches(title: string, word: string) {
  if (!word.startsWith("=")) return title.includes(word);
  return title.split(/[\s,.\-/()]+/).includes(word.slice(1));
}

/** The photo of a product, or null when there is none that is true to it. */
export function photoFor(title: string): string | null {
  // Frozen vegetables and the like come in a bag, not fresh.
  if (title.includes("קפוא")) return null;
  const name = PRODUCTS.find(([words]) => words.some((word) => matches(title, word)))?.[1];
  return name && PHOTOS.has(name) ? name : null;
}
