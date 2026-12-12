"use client";

import { useState } from "react";
import { useMoney, useReceipts } from "@/components/simple/data";
import { Icon } from "@/components/simple/icons";
import { downloadReport, inPeriod, periodLabel, type ReportPeriod } from "@/components/simple/moneyReport";
import { Chips, Sheet } from "@/components/simple/ui";

/** "הורדת דוח": the shown month, or its whole year, as an Excel file. */
export default function ReportButton({ month, className = "s-card s-link-row s-report-link" }: { month: string; className?: string }) {
  const { transactions } = useMoney();
  const receipts = useReceipts();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"month" | "year">("month");
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");

  const period: ReportPeriod = scope === "month" ? { kind: "month", month } : { kind: "year", year: Number(month.slice(0, 4)) };
  const count = transactions.filter((item) => inPeriod(item, period)).length;

  async function download() {
    setState("working");
    try {
      const result = await downloadReport(transactions, receipts, period);
      setState(result === "cancelled" ? "idle" : "done");
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setState("idle");
          setOpen(true);
        }}
      >
        <span>
          <Icon name="file" /> הורדת דוח (Excel)
        </span>
        <span aria-hidden="true">‹</span>
      </button>
      <Sheet open={open} title="הורדת דוח" onClose={() => setOpen(false)}>
        <div className="s-form">
          <p className="s-label" id="report-scope-label">על איזו תקופה?</p>
          <div aria-labelledby="report-scope-label">
            <Chips
              options={[
                { id: "month", label: periodLabel({ kind: "month", month }) },
                { id: "year", label: periodLabel({ kind: "year", year: Number(month.slice(0, 4)) }) },
              ]}
              value={scope}
              onChange={(next) => {
                setScope(next);
                setState("idle");
              }}
            />
          </div>
          <p className="s-hint">
            קובץ Excel עם סיכום (נכנס, יצא, לפי קטגוריה{scope === "year" ? ", לפי חודש" : ""}) ורשימת כל התנועות ·{" "}
            {count === 1 ? "תנועה אחת" : `${count} תנועות`}.
          </p>
          <button type="button" className="s-primary" disabled={count === 0 || state === "working"} onClick={() => void download()}>
            {state === "working" ? "מכינים את הקובץ…" : count === 0 ? "אין תנועות בתקופה הזו" : "הורדה"}
          </button>
          {state === "done" && (
            <p className="s-saved-line" role="status">
              ✓ הקובץ מוכן
            </p>
          )}
          {state === "error" && (
            <p className="s-detail" role="alert">
              לא הצלחנו להכין את הקובץ. נסו שוב.
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
