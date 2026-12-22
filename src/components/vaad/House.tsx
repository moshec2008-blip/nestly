import { balance, isCurrent, owes, unpaidMonths, type Books } from "@/lib/vaad/model";
import { money } from "@/lib/vaad/texts";

/** The building's front: a lit window paid, a lowered shutter owes. Without onOpen: neighbours' version, no amounts. */
export default function House({ books, month, onOpen }: { books: Books; month: string; onOpen?: (id: string) => void }) {
  const current = books.accounts.filter(isCurrent);
  const { perFloor } = books.building;
  const floors: Array<typeof current> = [];
  for (let i = 0; i < current.length; i += perFloor) floors.unshift(current.slice(i, i + perFloor));
  return (
    <section className="s-card v-house" aria-label="הדירות בבניין">
      {floors.map((floor) => (
        <div key={floor[0].id} className="v-floor" style={{ gridTemplateColumns: `repeat(${perFloor}, minmax(0, 1fr))` }}>
          {floor.map((account) => {
            const left = balance(books, account, month);
            const debt = owes(left);
            // Neighbours see one fixed height: how many months is between the apartment and the committee.
            const height = !debt ? 0 : onOpen ? Math.min(100, 30 + unpaidMonths(books, account, month).length * 14) : 60;
            const inside = (
              <>
                <i aria-hidden="true"><i style={{ height: `${height}%` }} /></i>
                <b>{account.num}</b>
                {/* A name next to a debt is for the committee only. */}
                {onOpen && <em>{account.name.replace(/^משפחת /, "")}</em>}
                <span>{!debt ? "שולם" : onOpen ? money(left) : "פתוח"}</span>
              </>
            );
            return onOpen ? (
              <button key={account.id} type="button" className="v-window" data-debt={debt ? "true" : undefined} onClick={() => onOpen(account.id)}>{inside}</button>
            ) : (
              <div key={account.id} className="v-window" data-debt={debt ? "true" : undefined}>{inside}</div>
            );
          })}
        </div>
      ))}
      <p className="v-legend">חלון מואר: שולם. תריס מורד: יש חוב.</p>
    </section>
  );
}
