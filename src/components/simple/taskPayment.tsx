"use client";

import { useState } from "react";
import type { FamilyTask } from "@/data/tasks";
import { categoryLabel, useMoney, useTasks } from "@/components/simple/data";
import { guessExpenseCategory, paymentFromTask } from "@/components/simple/categoryGuess";
import { formatMoney, todayIso } from "@/components/simple/format";
import PaidPrompt from "@/components/simple/PaidPrompt";
import { fixedOfTask, useFixedPayments, type FixedPayment } from "@/components/simple/fixedPayments";

/**
 * Ticking off a task, wherever it is shown. A payment task ("לשלם ארנונה")
 * gets one quiet follow-up — "כמה שולם?" — that records the expense.
 * Home and the tasks screen use this same hook, so they behave alike.
 */
export function useTaskToggle() {
  const { tasks, toggle: toggleTask } = useTasks();
  const { add, transactions } = useMoney();
  const { items: fixed } = useFixedPayments();
  const [paying, setPaying] = useState<{ task: FamilyTask; name: string; fixed?: FixedPayment } | null>(null);
  const [note, setNote] = useState("");

  function toggle(id: string) {
    const task = tasks.find((item) => item.id === id);
    toggleTask(id);
    if (!task) return;
    if (task.status === "done") {
      // Back to the list: drop a pending question about it.
      if (paying?.task.id === id) setPaying(null);
      return;
    }
    // A reminder from a fixed payment knows its name, category and usual amount.
    const from = fixedOfTask(task.id, fixed);
    const name = from?.title ?? paymentFromTask(task.title);
    if (name) {
      setNote("");
      setPaying({ task, name, fixed: from });
    }
  }

  const category = paying
    ? (paying.fixed?.category ?? guessExpenseCategory(paying.name, transactions) ?? "חשבונות")
    : "חשבונות";

  const followUp = (
    <>
      {note && (
        <p className="s-saved-line s-paid-done" role="status">
          {note}
        </p>
      )}
      {paying && (
        <PaidPrompt
          title={`״${paying.task.title}״ בוצע. כמה שולם?`}
          hint={`נרשם בכספים בקטגוריית ״${categoryLabel(category)}״.`}
          initialAmount={paying.fixed?.amount}
          key={paying.task.id}
          onSave={(amount) => {
            add({ type: "expense", amount, title: paying.name, category, date: todayIso() });
            setNote(`✓ ${formatMoney(amount)} על ${paying.name} נרשמו בכספים`);
            setPaying(null);
          }}
          onSkip={() => setPaying(null)}
        />
      )}
    </>
  );

  return { tasks, toggle, followUp };
}
