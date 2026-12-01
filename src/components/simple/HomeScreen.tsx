"use client";

import Link from "next/link";
import { useMoney, useMyName, useShopping, useTasks } from "@/components/simple/data";
import { addDays, formatLongToday, formatMoney, greeting, todayIso } from "@/components/simple/format";
import { TaskRow } from "@/components/simple/TasksScreen";

export default function HomeScreen() {
  const name = useMyName();
  const { items } = useShopping();
  const { tasks, toggle } = useTasks();
  const { transactions } = useMoney();

  const today = todayIso();
  const toBuy = items.filter((item) => !item.purchased);
  const todays = tasks
    .filter((t) => t.status === "open" && t.dueDate && t.dueDate <= today)
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const nextAppointment = tasks
    .filter((t) => t.status === "open" && t.kind === "appointment" && t.dueDate > today && t.dueDate <= addDays(today, 7))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  const month = today.slice(0, 7);
  const monthItems = transactions.filter((t) => t.date.startsWith(month));
  const income = monthItems.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = monthItems.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);

  return (
    <div className="s-stack">
      <section className="s-greeting">
        <p className="s-greeting-date">{formatLongToday()}</p>
        <h2 className="s-greeting-title">
          {greeting()}
          {name ? `, ${name}` : ""}
        </h2>
      </section>

      <section className="s-card">
        <header className="s-card-header">
          <h2>היום</h2>
          {todays.length > 0 && <span className="s-count">{todays.length}</span>}
        </header>
        {todays.length === 0 ? (
          <p className="s-calm">אין משימות להיום. יום רגוע 🌿</p>
        ) : (
          <ul className="s-list">
            {todays.slice(0, 5).map((task) => (
              <TaskRow key={task.id} task={task} onToggle={() => toggle(task.id)} onOpen={() => undefined} />
            ))}
          </ul>
        )}
        {nextAppointment && (
          <p className="s-footnote">
            🕒 התור הבא: <strong>{nextAppointment.title}</strong>
            {nextAppointment.time ? ` בשעה ${nextAppointment.time}` : ""}
          </p>
        )}
        <Link href="/tasks" className="s-card-link">לכל המשימות והתורים</Link>
      </section>

      <Link href="/shopping" className="s-card s-tile">
        <div className="s-tile-head">
          <span className="s-tile-icon" aria-hidden="true">🛒</span>
          <div>
            <h2>קניות</h2>
            <p>{toBuy.length === 0 ? "הרשימה ריקה" : `${toBuy.length} מוצרים לקנות`}</p>
          </div>
        </div>
        {toBuy.length > 0 && (
          <p className="s-tile-preview">
            {toBuy.slice(0, 4).map((item) => item.title).join(" · ")}
            {toBuy.length > 4 ? " …" : ""}
          </p>
        )}
      </Link>

      <Link href="/finance" className="s-card s-tile">
        <div className="s-tile-head">
          <span className="s-tile-icon" aria-hidden="true">💰</span>
          <div>
            <h2>כספים החודש</h2>
            <p>
              {monthItems.length === 0
                ? "עוד לא נרשם כלום החודש"
                : `נשאר ${formatMoney(income - expense)}`}
            </p>
          </div>
        </div>
        {monthItems.length > 0 && (
          <div className="s-hero-split s-hero-split-small">
            <div>
              <span className="s-dot s-dot-in" aria-hidden="true" />
              נכנס <strong>{formatMoney(income)}</strong>
            </div>
            <div>
              <span className="s-dot s-dot-out" aria-hidden="true" />
              יצא <strong>{formatMoney(expense)}</strong>
            </div>
          </div>
        )}
      </Link>
    </div>
  );
}
