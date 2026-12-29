"use client";

import { useMemo, useState } from "react";
import type { FamilyTask } from "@/data/tasks";
import { useTasks } from "@/components/simple/data";
import { useTaskToggle } from "@/components/simple/taskPayment";
import { addDays, formatFriendlyDate, todayIso } from "@/components/simple/format";
import { TaskForm } from "@/components/simple/QuickAdd";
import { CheckCircle, Sheet } from "@/components/simple/ui";
import { dayName, shortDate, taskWhen } from "@/components/simple/weekRack";

const NEAR = ["late", "today", "tomorrow"];

type Group = { id: string; title: string; items: FamilyTask[] };

function sortTasks(a: FamilyTask, b: FamilyTask) {
  return (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || (a.time ?? "").localeCompare(b.time ?? "");
}

function TaskRow({ task, today, onToggle, onOpen }: { task: FamilyTask; today: string; onToggle: () => void; onOpen: () => void }) {
  const done = task.status === "done";
  const when = taskWhen(task, today);
  const rest = [task.place, task.owner ? `של ${task.owner}` : ""].filter(Boolean).join(" · ");

  return (
    <li className="w-task" data-done={done ? "true" : undefined}>
      <CheckCircle checked={done} onToggle={onToggle} label={done ? `החזרת ${task.title}` : `סימון ${task.title} כבוצע`} />
      <button type="button" className="w-task-main" onClick={onOpen}>
        <span className="w-task-title">{task.title}</span>
        {(when || rest) && (
          <span className="w-task-sub">
            {when && <strong>{when}</strong>}
            {when && rest ? " · " : ""}
            {rest}
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * The whole rack, along the wall: one rail, and a hook for every stretch of time.
 * The light falls on the nearest one that has something; what is overdue hangs above it in red.
 */
export default function TasksScreen() {
  const { remove } = useTasks();
  const { tasks, toggle, followUp } = useTaskToggle();
  const [adding, setAdding] = useState<"task" | "appointment" | null>(null);
  const [selected, setSelected] = useState<FamilyTask | null>(null);
  const [showDone, setShowDone] = useState(false);

  const today = todayIso();

  const groups = useMemo<Group[]>(() => {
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
  }, [tasks, today]);
  const lit = groups.find((group) => group.id !== "late" && group.id !== "anytime")?.id;
  const columns = [groups.filter((group) => NEAR.includes(group.id)), groups.filter((group) => !NEAR.includes(group.id))].filter((column) => column.length > 0);

  const done = tasks
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

  return (
    <div className="s-stack">
      {followUp}
      <section className="w-board" data-columns={columns.length} aria-label="משימות ותורים פתוחים">
        <div className="m-front w-front" data-tour="task-buttons">
          <button type="button" className="m-action" onClick={() => setAdding("task")}>
            <span aria-hidden="true">+</span> משימה
          </button>
          <button type="button" className="m-action m-scan" onClick={() => setAdding("appointment")}>
            <span aria-hidden="true">+</span> תור
          </button>
        </div>
        {groups.length === 0 ? (
          <div className="w-free">
            <h2>אין משימות פתוחות</h2>
            <p>כל הכבוד! אפשר להוסיף משימה או תור בכפתורים למעלה.</p>
          </div>
        ) : (
          <div className="w-cols">
            {columns.map((column) => (
              <div key={column[0].id}>
                {column.map((group) => (
                  <section key={group.id} className="w-group" data-id={group.id} data-lit={group.id === lit ? "true" : undefined}>
                    <h2>
                      <span className="w-hook">{group.items.length}</span>
                      {group.title}
                      {(group.id === "today" || group.id === "tomorrow") && <small>{dayName(group.items[0].dueDate)}, {shortDate(group.items[0].dueDate)}</small>}
                    </h2>
                    <ul>
                      {group.items.map((task) => (
                        <TaskRow key={task.id} task={task} today={today} onToggle={() => toggle(task.id)} onOpen={() => setSelected(task)} />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {done.length > 0 && (
        <section className="w-done">
          <h2>
            <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              בוצעו <small>{done.length}</small>
              <span className="s-chevron" data-open={showDone ? "true" : undefined} aria-hidden="true">‹</span>
            </button>
          </h2>
          {showDone && (
            <ul>
              {done.slice(0, 30).map((task) => (
                <TaskRow key={task.id} task={task} today={today} onToggle={() => toggle(task.id)} onOpen={() => setSelected(task)} />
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
            <dl className="s-facts">
              <div>
                <dt>מתי</dt>
                <dd>
                  {selected.dueDate ? formatFriendlyDate(selected.dueDate) : "בלי תאריך"}
                  {selected.time ? ` · ${selected.time}` : ""}
                </dd>
              </div>
              {selected.place && (
                <div>
                  <dt>איפה</dt>
                  <dd>{selected.place}</dd>
                </div>
              )}
              {selected.owner && (
                <div>
                  <dt>של מי</dt>
                  <dd>{selected.owner}</dd>
                </div>
              )}
            </dl>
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
