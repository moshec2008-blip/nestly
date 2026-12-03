"use client";

import Link from "next/link";
import { useEffect } from "react";
import { formatMoney } from "@/components/simple/format";
import { debtLeft, recordDueRepayments, summarize, useModuleAccess, useWealth } from "@/components/simple/wealth";
import { Icon } from "@/components/simple/icons";

/** Entry to balances and debts ("the full picture") from the money screen (hidden without access). */
export default function WealthCard() {
  const access = useModuleAccess("wealth", "none");
  const { items } = useWealth();
  if (!access || access === "none") return null;

  const summary = summarize(items);
  const open = items.filter((item) => item.kind === "loan" || (item.kind === "debt" && debtLeft(item) > 0)).length;

  return (
    <Link href="/wealth" className="h-line w-entry" data-tour="wealth">
      <span className="h-line-icon">
        <Icon name="scale" />
      </span>
      <span className="h-line-text">
        <strong>יתרות וחובות</strong>
        <span className="w-entry-sub">
          {items.length === 0
            ? "חשבונות, חסכונות, הלוואות וחובות — מה יש לנו ומה עלינו"
            : `שווי נקי ${summary.net < 0 ? "−" : ""}${formatMoney(Math.abs(summary.net))}${open ? ` · ${open} הלוואות וחובות` : ""}`}
        </span>
      </span>
      <span className="h-line-chevron" aria-hidden="true">‹</span>
    </Link>
  );
}

/** Quietly record this month's loan repayments as expenses, from any screen. */
export function LoanAutopay() {
  const access = useModuleAccess("wealth", "none");
  const { items } = useWealth();
  useEffect(() => {
    if (access === "edit" && items.length) recordDueRepayments(items);
  }, [access, items]);
  return null;
}
