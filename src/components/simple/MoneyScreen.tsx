"use client";

import { useMemo, useState } from "react";
import type { FinanceTransaction } from "@/data/finance";
import { useMoney, useReceipts, type ScannedReceipt } from "@/components/simple/data";
import { formatFriendlyDate, formatMoney, formatMonth } from "@/components/simple/format";
import { MoneyForm } from "@/components/simple/QuickAdd";
import BudgetCard from "@/components/simple/BudgetCard";
import FileDrop from "@/components/simple/FileDrop";
import WealthCard from "@/components/simple/WealthCard";
import ImportStatement from "@/components/simple/ImportStatement";
import ScanReceipt from "@/components/simple/ScanReceipt";
import { Empty, Sheet } from "@/components/simple/ui";

function monthKey(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

export default function MoneyScreen() {
  const { transactions, remove } = useMoney();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [adding, setAdding] = useState<"income" | "expense" | null>(null);
  const [selected, setSelected] = useState<FinanceTransaction | null>(null);
  const receipts = useReceipts();
  const [receiptQuery, setReceiptQuery] = useState("");
  const [openReceipt, setOpenReceipt] = useState<ScannedReceipt | null>(null);

  const key = monthKey(cursor.year, cursor.month);
  const isCurrentMonth = cursor.year === now.getFullYear() && cursor.month === now.getMonth();

  const monthItems = useMemo(
    () =>
      transactions
        .filter((item) => item.date.startsWith(key))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [key, transactions]
  );

  const income = monthItems.filter((i) => i.type === "income").reduce((sum, i) => sum + i.amount, 0);
  const expense = monthItems.filter((i) => i.type === "expense").reduce((sum, i) => sum + i.amount, 0);
  const left = income - expense;

  const byCategory = useMemo(() => {
    const totals = new Map<string, number>();
    monthItems
      .filter((i) => i.type === "expense")
      .forEach((i) => totals.set(i.category, (totals.get(i.category) ?? 0) + i.amount));
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [monthItems]);

  const byDay = useMemo(() => {
    const groups = new Map<string, FinanceTransaction[]>();
    monthItems.forEach((item) => {
      const list = groups.get(item.date) ?? [];
      list.push(item);
      groups.set(item.date, list);
    });
    return Array.from(groups.entries());
  }, [monthItems]);

  function shiftMonth(delta: number) {
    setCursor((current) => {
      const date = new Date(current.year, current.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  }

  return (
    <div className="s-stack">
      <div className="s-month" data-tour="month">
        <button type="button" className="s-icon-button" onClick={() => shiftMonth(-1)} aria-label="החודש הקודם">
          ›
        </button>
        <span className="s-month-label">{formatMonth(cursor.year, cursor.month)}</span>
        <button
          type="button"
          className="s-icon-button"
          onClick={() => shiftMonth(1)}
          disabled={isCurrentMonth}
          aria-label="החודש הבא"
        >
          ‹
        </button>
      </div>

      <section className="s-hero-money">
        <p className="s-hero-label">{income === 0 ? "יצא החודש" : left >= 0 ? "נשאר החודש" : "חריגה החודש"}</p>
        <p className="s-hero-amount" data-negative={income > 0 && left < 0 ? "true" : undefined}>
          {formatMoney(income === 0 ? expense : Math.abs(left))}
        </p>
        <div className="s-hero-split">
          <div>
            <span className="s-dot s-dot-in" aria-hidden="true" />
            נכנס <strong>{formatMoney(income)}</strong>
          </div>
          <div>
            <span className="s-dot s-dot-out" aria-hidden="true" />
            יצא <strong>{formatMoney(expense)}</strong>
          </div>
        </div>
      </section>

      <BudgetCard month={key} isCurrentMonth={isCurrentMonth} />

      <div className="s-row-2" data-tour="money-buttons">
        <button type="button" className="s-big-action s-big-out" onClick={() => setAdding("expense")}>
          <span aria-hidden="true">−</span> הוצאה
        </button>
        <button type="button" className="s-big-action s-big-in" onClick={() => setAdding("income")}>
          <span aria-hidden="true">+</span> הכנסה
        </button>
      </div>

      <div className="s-row-2">
        <ScanReceipt label="📷 צילום קבלה" className="s-big-action" dataTour="scan" acceptDrops />
        <ImportStatement className="s-big-action" />
      </div>
      <p className="s-drop-hint">אפשר גם לגרור לכאן קבלות, תדפיסים וקובצי Excel מהמחשב.</p>
      <FileDrop />
      <WealthCard />

      {byCategory.length > 0 && (
        <section className="s-card">
          <header className="s-card-header">
            <h2>לאן הלך הכסף</h2>
          </header>
          <ul className="s-bars">
            {byCategory.map(([category, total]) => (
              <li key={category}>
                <div className="s-bar-text">
                  <span>{category}</span>
                  <strong>{formatMoney(total)}</strong>
                </div>
                <div className="s-bar-track">
                  <div className="s-bar-fill" style={{ width: `${Math.max(4, (total / expense) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="s-card">
        <header className="s-card-header">
          <h2>מה היה החודש</h2>
          <span className="s-count">{monthItems.length}</span>
        </header>
        {byDay.length === 0 ? (
          <Empty icon="📒" title="עוד אין כאן כלום" text="לחצו על ״הוצאה״ או ״הכנסה״ כדי לרשום את הראשונה." />
        ) : (
          byDay.map(([date, list]) => (
            <div key={date}>
              <p className="s-day">{formatFriendlyDate(date)}</p>
              <ul className="s-list">
                {list.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="s-row s-row-button" onClick={() => setSelected(item)}>
                      <span className="s-money-icon" data-type={item.type} aria-hidden="true">
                        {item.type === "income" ? "+" : "−"}
                      </span>
                      <span className="s-row-main">
                        <span className="s-row-title">{item.title}</span>
                        {item.title !== item.category && <span className="s-row-sub">{item.category}</span>}
                      </span>
                      <span className="s-money-amount" data-type={item.type}>
                        {item.type === "income" ? "+" : "−"}
                        {formatMoney(item.amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="s-card" data-tour="receipts">
        <header className="s-card-header">
          <h2>🧾 הקבלות שלנו</h2>
          <span className="s-count">{receipts.length}</span>
        </header>
        {receipts.length === 0 ? (
          <Empty
            icon="🧾"
            title="עוד לא נסרקו קבלות"
            text="כל קבלה שתצלמו תישמר כאן לפי חודש, עם כל המוצרים והמחירים."
          />
        ) : (
          <>
            <div className="s-pad-x">
              <input
                id="receipts-search"
                className="s-input"
                value={receiptQuery}
                onChange={(event) => setReceiptQuery(event.target.value)}
                placeholder="חיפוש לפי חנות או מוצר, בכל החודשים"
              />
            </div>
            {(() => {
              const query = receiptQuery.trim();
              const shown = (
                query
                  ? receipts.filter(
                      (receipt) =>
                        receipt.merchant.includes(query) || receipt.items.some((item) => item.name.includes(query))
                    )
                  : receipts.filter((receipt) => receipt.date.startsWith(key))
              ).sort((a, b) => b.date.localeCompare(a.date));

              if (shown.length === 0) {
                return (
                  <p className="s-calm">
                    {query ? "לא נמצאה קבלה כזו." : "לא נסרקו קבלות בחודש הזה. אפשר לעבור חודש עם החצים למעלה."}
                  </p>
                );
              }

              return (
                <ul className="s-list">
                  {shown.map((receipt) => (
                    <li key={receipt.id}>
                      <button type="button" className="s-row s-row-button" onClick={() => setOpenReceipt(receipt)}>
                        <span className="s-row-main">
                          <span className="s-row-title">{receipt.merchant || "קבלה"}</span>
                          <span className="s-row-sub">
                            {formatFriendlyDate(receipt.date)} · {receipt.items.length} מוצרים
                          </span>
                        </span>
                        <span className="s-money-amount">{formatMoney(receipt.total)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </>
        )}
      </section>

      <Sheet
        open={openReceipt !== null}
        title={openReceipt ? `${openReceipt.merchant || "קבלה"} · ${formatFriendlyDate(openReceipt.date)}` : ""}
        onClose={() => setOpenReceipt(null)}
      >
        {openReceipt && (
          <div className="s-form">
            <p className="s-detail">
              סה״כ <strong>{formatMoney(openReceipt.total)}</strong>
            </p>
            <ul className="s-list s-scan-items">
              {openReceipt.items.map((item, index) => (
                <li key={`${item.name}-${index}`} className="s-row">
                  <span className="s-row-main">
                    <span className="s-row-title">{item.name}</span>
                    {item.quantity > 1 && <span className="s-row-sub">×{item.quantity}</span>}
                  </span>
                  {item.price ? <span className="s-money-amount">{formatMoney(item.price)}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Sheet>

      <Sheet
        open={adding !== null}
        title={adding === "income" ? "הכנסה חדשה" : "הוצאה חדשה"}
        onClose={() => setAdding(null)}
      >
        {adding && <MoneyForm type={adding} onDone={() => setAdding(null)} />}
      </Sheet>

      <Sheet open={selected !== null} title={selected?.title ?? ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="s-form">
            <p className="s-detail">
              {selected.type === "income" ? "הכנסה" : "הוצאה"} של <strong>{formatMoney(selected.amount)}</strong>
              <br />
              {selected.category} · {formatFriendlyDate(selected.date)}
            </p>
            <button
              type="button"
              className="s-danger"
              onClick={() => {
                remove(selected.id);
                setSelected(null);
              }}
            >
              מחיקה
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
