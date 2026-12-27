"use client";

import { useEffect, useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { formatForeign } from "@/components/simple/currency";
import type { ScannedReceipt } from "@/components/simple/data";
import { formatFriendlyDate, formatMoneyExact } from "@/components/simple/format";
import { Icon } from "@/components/simple/icons";
import ReceiptActions from "@/components/simple/ReceiptActions";
import { openReceiptPhoto } from "@/components/simple/receiptPhotos";

/** A receipt shows its own currency (a receipt from abroad). */
export function receiptMoney(amount: number, currency?: string) {
  return currency ? formatForeign(amount, currency) : formatMoneyExact(amount);
}

/** One original photo or PDF, shown at once; a tap opens it full size. */
export function Original({ path, index, count }: { path: string; index: number; count: number }) {
  const [state, setState] = useState<{ src: string; href: string; pdf: boolean } | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = (first: boolean) =>
      openReceiptPhoto(path).then(
        // A family photo's link lives five minutes: only the link is renewed, the picture stays.
        ({ url, pdf }) => alive && setState((current) => ({ src: current && current !== "failed" ? current.src : url, href: url, pdf })),
        () => alive && first && setState("failed")
      );
    void load(true);
    const timer = window.setInterval(() => void load(false), 4 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [path, attempt]);

  const name = count > 1 ? `צילום ${index + 1} מתוך ${count}` : "צילום הקבלה המקורי";
  if (state === null) return <p className="s-calm" role="status">פותחים את {name}…</p>;
  if (state === "failed") {
    return (
      <div className="s-detail" role="alert">
        לא הצלחנו לפתוח את הצילום. בדקו את החיבור לאינטרנט.{" "}
        <button type="button" className="s-text-button" onClick={() => { setState(null); setAttempt((value) => value + 1); }}>
          נסו שוב
        </button>
      </div>
    );
  }
  if (state.pdf) {
    return (
      <a className="s-primary td-open" href={state.href} target="_blank" rel="noopener noreferrer">
        <Icon name="file" size={20} /> פתיחת הקבלה המקורית (PDF)
      </a>
    );
  }
  return (
    <figure className="s-receipt-figure">
      <figcaption className="s-label">{name}</figcaption>
      <a href={state.href} target="_blank" rel="noopener noreferrer" aria-label={`${name} — פתיחה בגודל מלא`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={state.src} alt={name} className="s-receipt-photo" onError={() => setState("failed")} />
      </a>
    </figure>
  );
}

/** A saved receipt in a list. */
export function ReceiptRow({ receipt, onOpen }: { receipt: ScannedReceipt; onOpen: () => void }) {
  return (
    <button type="button" className="s-row s-row-button" onClick={onOpen}>
      <span className="s-row-main">
        <span className="s-row-title">{receipt.merchant || "קבלה"}</span>
        <span className="s-row-sub">
          {[
            formatFriendlyDate(receipt.date),
            receipt.items.length === 1 ? "מוצר אחד" : receipt.items.length ? `${receipt.items.length} מוצרים` : "",
            receipt.photos?.length ? "יש צילום" : "בלי צילום",
          ].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="s-money-amount">{receiptMoney(receipt.total, receipt.currency)}</span>
      <span className="s-chev" aria-hidden="true">‹</span>
    </button>
  );
}

/** A receipt with all its photos; `list` is what the arrows walk through. */
export default function ReceiptView({
  receipt,
  list,
  expense,
  canEdit = true,
  onOpen,
  onExpenseChange,
  onClose,
}: {
  receipt: ScannedReceipt;
  list: ScannedReceipt[];
  expense?: FinanceTransaction;
  canEdit?: boolean;
  onOpen: (receipt: ScannedReceipt) => void;
  onExpenseChange: (id: string, patch: Partial<FinanceTransaction>) => void;
  onClose: () => void;
}) {
  const at = list.findIndex((item) => item.id === receipt.id);
  const photos = receipt.photos ?? [];
  return (
    <div className="s-form">
      {at >= 0 && list.length > 1 && (
        <nav className="s-receipt-nav" aria-label="מעבר בין קבלות">
          <button type="button" className="s-text-button" disabled={at === 0} onClick={() => onOpen(list[at - 1])}>
            <span aria-hidden="true">›</span> הקודמת
          </button>
          <span aria-live="polite">קבלה {at + 1} מתוך {list.length}</span>
          <button type="button" className="s-text-button" disabled={at === list.length - 1} onClick={() => onOpen(list[at + 1])}>
            הבאה <span aria-hidden="true">‹</span>
          </button>
        </nav>
      )}
      <p className="s-detail">
        סה״כ <strong>{receiptMoney(receipt.total, receipt.currency)}</strong>
      </p>
      {(receipt.number || receipt.time) && (
        <p className="s-hint">
          {receipt.number && <>מספר קבלה <bdi>{receipt.number}</bdi></>}
          {receipt.number && receipt.time && " · "}
          {receipt.time && `שעה ${receipt.time}`}
        </p>
      )}
      {expense && (
        <p className="s-hint">
          רשומה בכספים כהוצאה אחת: {expense.title} · {formatMoneyExact(expense.amount)}
        </p>
      )}
      {photos.length ? (
        photos.map((path, index) => <Original key={path} path={path} index={index} count={photos.length} />)
      ) : (
        <p className="s-hint">לקבלה הזו לא נשמר צילום. הפרטים שנקראו ממנה מופיעים כאן.</p>
      )}
      {receipt.items.length > 0 && (
        <ul className="s-list s-scan-items">
          {receipt.items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="s-row">
              <span className="s-row-main">
                <span className="s-row-title">{item.name}</span>
                {item.quantity > 1 && <span className="s-row-sub">×{item.quantity}</span>}
              </span>
              {item.price ? <span className="s-money-amount">{receiptMoney(item.price, receipt.currency)}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <ReceiptActions
          key={receipt.id}
          receipt={receipt}
          expense={expense}
          onExpenseChange={onExpenseChange}
          onChanged={onOpen}
          onRemoved={onClose}
        />
      )}
    </div>
  );
}
