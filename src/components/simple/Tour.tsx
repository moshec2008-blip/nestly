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
      text: "שני דברים קטנים, ואפשר להתחיל. לחיצה בכל מקום אחר סוגרת את ההסבר.",
    },
    {
      target: "add",
      title: "כפתור ההוספה",
      text: "מכאן מוסיפים הכול: מוצר לקנייה, הוצאה, הכנסה, משימה או תור. מה שמוסיפים מופיע מיד אצל כל המשפחה.",
    },
    {
      target: "menu",
      title: "בני משפחה והתראות",
      text: "בתפריט הזה מצרפים בני משפחה, מפעילים התראות על תורים, וחוזרים להסברים על כל מסך.",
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
      title: "הקבועים שלנו",
      text: "כאן נשמרים המוצרים שאתם קונים בדרך כלל, מחולקים למחלקות. לפני קנייה מסמנים מה צריך הפעם ומכוונים כמות.",
    },
    {
      target: "regulars-tab",
      title: "סריקת קבלה ממלאת את הקבועים",
      text: "בלשונית הזו יש כפתור לצילום קבלה. אחרי קנייה בסופר מצלמים, והאפליקציה לומדת לבד מה אתם קונים ובאיזו כמות.",
    },
    {
      target: "shop-list",
      title: "קונים ומסמנים",
      text: "מוצר שחסר מואר. בסופר לוחצים עליו, והאור שלו כבה. לחיצה על המספר שלידו משנה כמות, ובפירות, ירקות ובשר גם משקל.",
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
      title: "סריקת קבלה או חשבון",
      text: "מצלמים, והאפליקציה מזהה סכום, תאריך וחנות, רושמת את ההוצאה ושומרת את המוצרים. קבלה ארוכה מצלמים בכמה חלקים.",
    },
    {
      target: "statement",
      title: "תדפיס בנק או אשראי",
      text: "מורידים את התדפיס מאתר הבנק או חברת האשראי — Excel, ‏PDF או צילום מסך — והתנועות נכנסות בבת אחת. מה שכבר רשום לא ייספר פעמיים.",
    },
    {
      target: "month",
      title: "מעבר בין חודשים",
      text: "החצים מעבירים חודש קדימה או אחורה.",
    },
    {
      target: "receipts",
      title: "הקבלות שלנו",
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

/**
 * Only the short home welcome starts by itself. The other screens explain
 * themselves in place; their tours run when someone asks to see them again.
 */
function shouldStart(id: TourId) {
  try {
    const value = window.localStorage.getItem(storageKey(id));
    return id === "home" ? value !== "done" : value === "requested";
  } catch {
    return false;
  }
}

export function resetTours() {
  try {
    (Object.keys(TOURS) as TourId[]).forEach((id) => window.localStorage.setItem(storageKey(id), "requested"));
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
    if (!shouldStart(id)) return;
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
  const open = index !== null;

  // The tour never traps anyone: a tap outside the bubble (a tab, a button,
  // the add bar) closes it and does what was tapped.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".t-bubble")) finish();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") finish();
    }
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [finish, open]);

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
    <div className="t-layer" role="dialog" aria-modal="false" aria-label={step.title}>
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
