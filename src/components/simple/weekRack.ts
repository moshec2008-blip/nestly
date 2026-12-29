import type { FamilyTask } from "@/data/tasks";
import { addDays } from "@/components/simple/format";

const WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "שבת"];
const weekday = (iso: string) => new Date(`${iso}T12:00:00`).getDay();

/** 2026-12-27 → 27.12 */
export function shortDate(iso: string) {
  const [, month, day] = iso.split("-");
  return `${Number(day)}.${Number(month)}`;
}

export function dayName(iso: string) {
  const day = weekday(iso);
  return day === 6 ? "שבת" : `יום ${WEEKDAYS[day]}`;
}

/** The day of a task as people say it. A week from now shares today's weekday, so it also gets its date. */
export function dayLabel(iso: string, today: string) {
  if (iso === today) return "היום";
  if (iso === addDays(today, 1)) return "מחר";
  const name = dayName(iso);
  return iso < addDays(today, 7) ? name : `${name}, ${shortDate(iso)}`;
}

/** When a task is, next to a heading that already says "today" or "tomorrow": only what the heading does not say. */
export function taskWhen(task: Pick<FamilyTask, "dueDate" | "time">, today: string) {
  const { dueDate, time } = task;
  // A date half a year away or more, in another year, is not clear without the year.
  const far = dueDate && dueDate.slice(0, 4) !== today.slice(0, 4) && (dueDate > addDays(today, 180) || dueDate < addDays(today, -180));
  const date = dueDate ? `${shortDate(dueDate)}${far ? `.${dueDate.slice(0, 4)}` : ""}` : "";
  const day = !dueDate || dueDate === today || dueDate === addDays(today, 1) ? "" : dueDate < today ? `מ־${date}` : dueDate <= addDays(today, 7) ? dayLabel(dueDate, today) : date;
  return [day, time].filter(Boolean).join(" ");
}

/**
 * The rack by the front door: a hook for today and each of the next six days, with what hangs on it,
 * and the few tasks of the coming week. An overdue task still waits, so it hangs on today.
 * `lit` is the nearest day that has something; `now` is what is listed for it, `next` is the rest.
 */
export function weekRack(tasks: FamilyTask[], today: string, limit = 4) {
  const horizon = addDays(today, 7);
  const hook = (task: FamilyTask) => (task.dueDate < today ? today : task.dueDate);
  const waiting = tasks
    .filter((task) => task.status === "open" && task.dueDate && task.dueDate <= horizon)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.time || "99").localeCompare(b.time || "99"));
  const listed = waiting.slice(0, limit);
  const lit = listed[0] ? hook(listed[0]) : null;

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    const here = waiting.filter((task) => hook(task) === date);
    return {
      date,
      label: index === 0 ? "היום" : index === 1 ? "מחר" : WEEKDAYS[weekday(date)],
      day: Number(date.slice(8)),
      count: here.length,
      late: here.filter((task) => task.dueDate < today).length,
    };
  });
  return { days, lit, now: listed.filter((task) => hook(task) === lit), next: listed.filter((task) => hook(task) !== lit) };
}
