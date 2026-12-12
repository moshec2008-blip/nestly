"use client";

import Link from "next/link";
import { Icon } from "@/components/simple/icons";
import { formatShekels, loanTotals, useLoans } from "@/components/simple/loans";
import { useModuleAccess } from "@/components/simple/wealth";

/** Entry to the private loans ledger from the money screen (hidden without access to balances and debts). */
export default function LoansCard() {
  const access = useModuleAccess("wealth", "none");
  const { entries } = useLoans();
  if (!access || access === "none") return null;

  const totals = loanTotals(entries);
  const parts = [
    totals.owedToUs > 0 ? `חייבים לנו ${formatShekels(totals.owedToUs)}` : "",
    totals.weOwe > 0 ? `אנחנו חייבים ${formatShekels(totals.weOwe)}` : "",
  ].filter(Boolean);

  return (
    <Link href="/loans" className="h-line w-entry">
      <span className="h-line-icon">
        <Icon name="scale" />
      </span>
      <span className="h-line-text">
        <strong>הלוואות וחובות פרטיים</strong>
        <span className="w-entry-sub">
          {entries.length === 0 ? "מי חייב לנו, למי אנחנו חייבים, וכל החזר בדרך" : parts.join(" · ") || "אין חובות פתוחים"}
        </span>
      </span>
      <span className="h-line-chevron" aria-hidden="true">‹</span>
    </Link>
  );
}
