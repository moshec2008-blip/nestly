"use client";

import Link from "next/link";
import { useEffect } from "react";
import { formatMoney } from "@/components/simple/format";
import { summarizeBalances } from "@/components/simple/balances";
import { useLoans } from "@/components/simple/loans";
import { recordDueRepayments, useModuleAccess, useWealth } from "@/components/simple/wealth";
import { Icon } from "@/components/simple/icons";

/** Entry to balances and debts ("the full picture") from the money screen (hidden without access). */
export default function WealthCard() {
  const access = useModuleAccess("wealth", "none");
  const { items } = useWealth();
  const { entries } = useLoans();
  if (!access || access === "none") return null;

  const summary = summarizeBalances(items, entries);
  const empty = items.length === 0 && entries.length === 0;

  return (
    <Link href="/wealth" className="h-line w-entry" data-tour="wealth">
      <span className="h-line-icon">
        <Icon name="scale" />
      </span>
      <span className="h-line-text">
        <strong>יתרות וחובות</strong>
        <span className="w-entry-sub">
          {empty
            ? "חשבונות, חסכונות, הלוואות וחובות — מה יש לנו ומה עלינו"
            : `יש לנו ${formatMoney(summary.assets)} · חייבים לנו ${formatMoney(summary.owedToUs)} · אנחנו חייבים ${formatMoney(summary.weOwe)}`}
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
