"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";

type Step = {
  /** data-tour value of the element to point at; none = centred welcome card. */
  target?: string;
  title: string;
  text: string;
};

export type TourId = "home" | "shopping" | "finance" | "tasks";

const TOURS: Record<TourId, Step[]> = {
  home: [
    {
      title: "ברוכים הבאים ל-Nestly 👋",
      text: "כמה הסברים קצרים, ואתם מוכנים. אפשר לדלג בכל רגע, ולחזור להדרכה מהתפריט למעלה.",
    },
    {
      target: "money",
      title: "הכסף של החודש",
      text: "כמה נכנס, כמה יצא וכמה נשאר. לחיצה על הכרטיס פותחת את כל הפרטים.",
    },
    {
      target: "reminders",
      title: "תזכורות קרובות",
      text: "התורים והמשימות של השבוע. מסמנים וי כשמשהו בוצע.",
    },
    {
      target: "add",
      title: "כפתור ההוספה",
      text: "מכאן מוסיפים הכול: מוצר לקנייה, הוצאה, הכנסה, משימה או תור.",
    },
    {
      target: "menu",
      title: "🔔 התראות ובני משפחה",
      text: "בתפריט הזה מפעילים התראות על תורים, בטלפון או במחשב, מזמינים בני משפחה ובוחרים מה כל אחד רואה.",
    },
    {
      target: "tabs",
      title: "ארבעה מסכים, זה הכול",
      text: "בית, קניות, כספים ומשימות. כל מה שתוסיפו מופיע מיד גם אצל בני המשפחה.",
    },
  ],
  shopping: [
    {
      target: "shop-add",
      title: "מה חסר בבית?",
      text: "כותבים כאן מוצר ולוחצים פלוס. אפשר כמה מוצרים יחד עם פסיק ביניהם.",
    },
    {
      target: "regulars-tab",
      title: "⭐ הקבועים שלנו",
      text: "כאן נשמרים המוצרים שאתם קונים בדרך כלל, מחולקים למחלקות. לפני קנייה מסמנים מה צריך הפעם ומכוונים כמות.",
    },
    {
      target: "regulars-tab",
      title: "📷 סריקת קבלה ממלאת את הקבועים",
      text: "בלשונית הזו יש כפתור לצילום קבלה. אחרי קנייה בסופר מצלמים, והאפליקציה לומדת לבד מה אתם קונים ובאיזו כמות.",
    },
    {
      target: "shop-list",
      title: "קונים ומסמנים",
      text: "בסופר לוחצים על מוצר כדי לסמן שנקנה. בפירות, ירקות ובשר אפשר לבחור יחידות או משקל.",
    },
  ],
  finance: [
    {
      target: "money-buttons",
      title: "הוצאה או הכנסה בלחיצה",
      text: "בוחרים, מקלידים סכום ומסמנים על מה. בלי טפסים ארוכים.",
    },
    {
      target: "scan",
      title: "📷 צילום קבלה או חשבון",
      text: "מצלמים, והאפליקציה מזהה סכום, תאריך וחנות, רושמת את ההוצאה ושומרת את המוצרים. קבלה ארוכה מצלמים בכמה חלקים.",
    },
    {
      target: "statement",
      title: "📄 תדפיס בנק או אשראי",
      text: "מורידים את התדפיס מאתר הבנק או חברת האשראי — Excel, ‏PDF או צילום מסך — והתנועות נכנסות בבת אחת. מה שכבר רשום לא ייספר פעמיים.",
    },
    {
      target: "month",
      title: "מעבר בין חודשים",
      text: "החצים מעבירים חודש קדימה או אחורה.",
    },
    {
      target: "receipts",
      title: "🧾 הקבלות שלנו",
      text: "כל קבלה שנסרקה נשמרת כאן לפי חודש. מחפשים קבלה מאוקטובר? עוברים לאוקטובר, או מחפשים לפי שם החנות.",
    },
  ],
  tasks: [
    {
      target: "task-buttons",
      title: "משימה או תור",
      text: "משימה היא משהו לעשות בבית. תור הוא עם תאריך, שעה ומקום. הכול מסודר לפי היום, מחר והשבוע.",
    },
  ],
};

const storageKey = (id: TourId) => `nestly-tour-${id}`;

export function resetTours() {
  try {
    (Object.keys(TOURS) as TourId[]).forEach((id) => window.localStorage.removeItem(storageKey(id)));
  } catch {
    // ignore
  }
}

type Rect = { top: number; left: number; width: number; height: number };

export default function Tour({ id }: { id: TourId }) {
  const steps = TOURS[id];
  const [index, setIndex] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    let seen = true;
    try {
      seen = window.localStorage.getItem(storageKey(id)) === "done";
    } catch {
      seen = true;
    }
    if (seen) return;
    // Let the screen render its data first.
    const timer = window.setTimeout(() => setIndex(0), 700);
    return () => window.clearTimeout(timer);
  }, [id]);

  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(storageKey(id), "done");
    } catch {
      // ignore
    }
    setIndex(null);
  }, [id]);

  const step = index === null ? null : steps[index];

  useLayoutEffect(() => {
    if (!step) return;

    function measure() {
      const element = step?.target
        ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
        : null;
      if (!element) {
        setRect(null);
        return;
      }
      const box = element.getBoundingClientRect();
      setRect({ top: box.top, left: box.left, width: box.width, height: box.height });
    }

    const element = step.target
      ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
      : null;
    element?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  if (!step || index === null) {
    return null;
  }

  const last = index === steps.length - 1;
  const pad = 8;
  const viewportHeight = typeof window === "undefined" ? 800 : window.innerHeight;
  const below = rect ? rect.top + rect.height / 2 < viewportHeight / 2 : false;
  const bubbleStyle = rect
    ? below
      ? { top: rect.top + rect.height + pad + 14 }
      : { bottom: viewportHeight - rect.top + pad + 14 }
    : { top: "50%", transform: "translateY(-50%)" };

  return (
    <div className="t-layer" role="dialog" aria-modal="true" aria-label={step.title}>
      {rect ? (
        <div
          className="t-spot"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
          }}
        />
      ) : (
        <div className="t-dim" />
      )}

      <div className="t-bubble" style={bubbleStyle} data-arrow={rect ? (below ? "up" : "down") : undefined}>
        <p className="t-step">
          {index + 1} מתוך {steps.length}
        </p>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="t-actions">
          <button type="button" className="t-next" onClick={() => (last ? finish() : setIndex(index + 1))}>
            {last ? "הבנתי, מתחילים" : "הבא"}
          </button>
          {!last && (
            <button type="button" className="t-skip" onClick={finish}>
              דילוג
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
