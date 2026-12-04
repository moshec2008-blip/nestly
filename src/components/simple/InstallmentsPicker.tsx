"use client";

import { formatMoney } from "@/components/simple/format";
import { INSTALLMENT_CHOICES, installmentRange, splitInstallments } from "@/components/simple/installments";
import { Chips } from "@/components/simple/ui";

/** "בתשלומים?" — the same choice wherever a purchase is recorded. */
export default function InstallmentsPicker({
  id,
  value,
  onChange,
  total,
  date,
}: {
  id: string;
  value: number;
  onChange: (count: number) => void;
  total: number;
  date: string;
}) {
  const parts = total > 0 && value > 1 ? splitInstallments(total, value, date) : null;
  return (
    <>
      <p className="s-label" id={id}>בתשלומים?</p>
      <div aria-labelledby={id}>
        <Chips
          options={INSTALLMENT_CHOICES.map((count) => ({ id: String(count), label: count === 1 ? "תשלום אחד" : String(count) }))}
          value={String(value)}
          onChange={(count) => onChange(Number(count))}
        />
      </div>
      {parts && (
        <p className="s-hint">
          {parts[0].amount === parts[1].amount
            ? `${value} תשלומים של ${formatMoney(parts[1].amount)}`
            : `${formatMoney(parts[0].amount)} ואז ${value - 1} × ${formatMoney(parts[1].amount)}`}{" "}
          · {installmentRange(date, value)}. בחודש הקנייה ייספרו {formatMoney(parts[0].amount)} בלבד, ובכל חודש אחר רק התשלום שלו.
        </p>
      )}
    </>
  );
}
