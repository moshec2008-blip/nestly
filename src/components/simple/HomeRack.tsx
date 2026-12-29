import Link from "next/link";
import type { FamilyTask } from "@/data/tasks";
import { openQuickAdd } from "@/components/simple/family";
import { CheckCircle } from "@/components/simple/ui";
import { dayLabel, shortDate, weekRack } from "@/components/simple/weekRack";

/**
 * The rack by the front door: seven days on one rail, a tag for every task, and the light on the
 * nearest day that has something. The tasks themselves hang right under it, so nothing is said twice.
 */
export default function HomeRack({ tasks, today, onToggle }: { tasks: FamilyTask[]; today: string; onToggle: (id: string) => void }) {
  const { days, lit, now, next } = weekRack(tasks, today);
  const check = (task: FamilyTask) => <CheckCircle checked={false} onToggle={() => onToggle(task.id)} label={`סימון ${task.title} כבוצע`} />;

  return (
    <section className="h-rack" aria-label="השבוע" data-tour="reminders">
      {/* The rows below say all of this in words. */}
      <div className="h-days" aria-hidden="true">
        {days.map((day) => (
          <div key={day.date} className="h-day" data-lit={day.date === lit ? "true" : undefined}>
            {day.label}
            <b>{day.day}</b>
            <span className="h-tags">
              {day.count > 3 ? (
                <i data-late={day.late > 0 ? "true" : undefined}>{day.count}</i>
              ) : (
                Array.from({ length: day.count }, (_, index) => <i key={index} data-late={index < day.late ? "true" : undefined} />)
              )}
            </span>
          </div>
        ))}
      </div>

      {now.length === 0 ? (
        <div className="h-free">
          <p>אין תורים או משימות לשבוע הקרוב.</p>
          <button type="button" onClick={() => openQuickAdd("choose")}>
            + תור או משימה
          </button>
        </div>
      ) : (
        <ul className="h-now">
          {now.map((task) => {
            const late = task.dueDate < today;
            const when = late
              ? `באיחור, מ־${shortDate(task.dueDate)}`
              : [task.dueDate === today ? "" : dayLabel(task.dueDate, today), task.time].filter(Boolean).join(" ");
            return (
              <li key={task.id} className="h-reminder">
                <div className="h-reminder-main">
                  <span className="h-reminder-title">{task.title}</span>
                  {(when || task.place) && (
                    <span className="h-reminder-when">
                      {when && <strong data-late={late ? "true" : undefined}>{when}</strong>}
                      {when && task.place ? " · " : ""}
                      {task.place}
                    </span>
                  )}
                </div>
                {check(task)}
              </li>
            );
          })}
        </ul>
      )}
      {next.length > 0 && (
        <ul className="h-next">
          {next.map((task) => (
            <li key={task.id} className="h-reminder">
              <span className="h-reminder-day">
                <strong>{dayLabel(task.dueDate, today)}</strong>
                {task.time}
              </span>
              <div className="h-reminder-main">
                <span className="h-reminder-title">{task.title}</span>
                {task.place && <span className="h-reminder-when">{task.place}</span>}
              </div>
              {check(task)}
            </li>
          ))}
        </ul>
      )}

      <Link href="/tasks" className="h-all">
        כל המשימות והתורים <span aria-hidden="true">‹</span>
      </Link>
    </section>
  );
}
