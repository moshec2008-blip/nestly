"use client";

import { useMemo, useState } from "react";
import type { FamilyTask } from "@/data/tasks";
import { categoryLabel, useMoney, useTasks } from "@/components/simple/data";
import { guessExpenseCategory, paymentFromTask } from "@/components/simple/categoryGuess";
import PaidPrompt from "@/components/simple/PaidPrompt";
import { addDays, formatFriendlyDate, formatMoney, todayIso } from "@/components/simple/format";
import { TaskForm } from "@/components/simple/QuickAdd";
import { CheckCircle, Empty, Sheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";

type Group = { id: string; title: string; items: FamilyTask[] };

function sortTasks(a: FamilyTask, b: FamilyTask) {
  return (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || (a.time ?? "").localeCompare(b.time ?? "");
}

export function TaskRow({
  task,
  onToggle,
  onOpen,
}: {
  task: FamilyTask;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const done = task.status === "done";
  const isAppointment = task.kind === "appointment";
  const details = [
    isAppointment ? "תור" : null,
    task.time ? `בשעה ${task.time}` : null,
    task.place || null,
    task.owner ? `של ${task.owner}` : null,
  ].filter(Boolean);

  return (
    <li className={done ? "s-row s-row-done" : "s-row"}>
      <CheckCircle checked={done} onToggle={onToggle} label={done ? `החזרת ${task.title}` : `סימון ${task.title} כבוצע`} />
      <button type="button" className="s-row-main" onClick={onOpen}>
        <span className="s-row-title">
          {isAppointment && <Icon name="clock" size={16} className="s-icon-inline" />}
          {task.title}
        </span>
        {details.length > 0 && <span className="s-row-sub">{details.join(" · ")}</span>}
      </button>
    </li>
  );
}

export default function TasksScreen() {
  const { tasks, toggle: toggleTask, remove } = useTasks();
  const { add: addMoney, transactions } = useMoney();
  const [paying, setPaying] = useState<{ task: FamilyTask; name: string } | null>(null);
  const [paidNote, setPaidNote] = useState("");

  // Done with "לשלם ארנונה"? One quiet question turns it into an expense.
  function toggle(id: string) {
    const task = tasks.find((item) => item.id === id);
    toggleTask(id);
    const name = task && task.status === "open" ? paymentFromTask(task.title) : null;
    if (task && name) {
      setPaidNote("");
      setPaying({ task, name });
    }
  }
  const [adding, setAdding] = useState<"task" | "appointment" | null>(null);
  const [selected, setSelected] = useState<FamilyTask | null>(null);
  const [showDone, setShowDone] = useState(false);

  const groups = useMemo<Group[]>(() => {
    const today = todayIso();
    const tomorrow = addDays(today, 1);
    const week = addDays(today, 7);
    const open = tasks.filter((t) => t.status === "open").sort(sortTasks);

    const result: Group[] = [
      { id: "late", title: "באיחור", items: open.filter((t) => t.dueDate && t.dueDate < today) },
      { id: "today", title: "היום", items: open.filter((t) => t.dueDate === today) },
      { id: "tomorrow", title: "מחר", items: open.filter((t) => t.dueDate === tomorrow) },
      { id: "week", title: "השבוע הקרוב", items: open.filter((t) => t.dueDate > tomorrow && t.dueDate <= week) },
      { id: "later", title: "בהמשך", items: open.filter((t) => t.dueDate > week) },
      { id: "anytime", title: "בלי תאריך", items: open.filter((t) => !t.dueDate) },
    ];

    return result.filter((group) => group.items.length > 0);
  }, [tasks]);

  const done = tasks
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

  return (
    <div className="s-stack">
      {paidNote && (
        <p className="s-saved-line s-paid-done" role="status">
          {paidNote}
        </p>
      )}
      {paying && (
        <PaidPrompt
          title={`״${paying.task.title}״ בוצע. כמה שולם?`}
          hint={`נרשם בכספים בקטגוריית ״${categoryLabel(guessExpenseCategory(paying.name, transactions) ?? "חשבונות")}״.`}
          onSave={(amount) => {
            addMoney({
              type: "expense",
              amount,
              title: paying.name,
              category: guessExpenseCategory(paying.name, transactions) ?? "חשבונות",
              date: todayIso(),
            });
            setPaidNote(`✓ ${formatMoney(amount)} על ${paying.name} נרשמו בכספים`);
            setPaying(null);
          }}
          onSkip={() => setPaying(null)}
        />
      )}
      <div className="s-row-2" data-tour="task-buttons">
        <button type="button" className="s-big-action" onClick={() => setAdding("task")}>
          <Icon name="check" /> משימה
        </button>
        <button type="button" className="s-big-action" onClick={() => setAdding("appointment")}>
          <Icon name="calendar" /> תור
        </button>
      </div>

      {groups.length === 0 ? (
        <section className="s-card">
          <Empty icon="🌿" title="אין משימות פתוחות" text="כל הכבוד! אפשר להוסיף משימה או תור בכפתורים למעלה." />
        </section>
      ) : (
        groups.map((group) => (
          <section key={group.id} className="s-card" data-tone={group.id === "late" ? "warn" : undefined}>
            <header className="s-card-header">
              <h2>{group.title}</h2>
              <span className="s-count">{group.items.length}</span>
            </header>
            <ul className="s-list">
              {group.items.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  onToggle={() => toggle(task.id)}
                  onOpen={() => setSelected(task)}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {done.length > 0 && (
        <section className="s-card s-card-quiet">
          <header className="s-card-header">
            <button type="button" className="s-disclosure" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              <h2>בוצעו</h2>
              <span className="s-count">{done.length}</span>
              <span className="s-chevron" data-open={showDone ? "true" : undefined} aria-hidden="true">‹</span>
            </button>
          </header>
          {showDone && (
            <ul className="s-list">
              {done.slice(0, 30).map((task) => (
                <TaskRow key={task.id} task={task} onToggle={() => toggle(task.id)} onOpen={() => setSelected(task)} />
              ))}
            </ul>
          )}
        </section>
      )}

      <Sheet
        open={adding !== null}
        title={adding === "appointment" ? "תור חדש" : "משימה חדשה"}
        onClose={() => setAdding(null)}
      >
        {adding && <TaskForm kind={adding} onDone={() => setAdding(null)} />}
      </Sheet>

      <Sheet open={selected !== null} title={selected?.title ?? ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="s-form">
            <p className="s-detail">
              {selected.kind === "appointment" ? "תור" : "משימה"}
              {selected.dueDate ? ` · ${formatFriendlyDate(selected.dueDate)}` : ""}
              {selected.time ? ` · ${selected.time}` : ""}
              {selected.place ? (
                <>
                  <br />
                  {selected.place}
                </>
              ) : null}
            </p>
            <button
              type="button"
              className="s-primary"
              onClick={() => {
                toggle(selected.id);
                setSelected(null);
              }}
            >
              {selected.status === "done" ? "החזרה לרשימה" : "סימון כבוצע"}
            </button>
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
