import { balance, floors, isCurrent, owes, unpaidMonths, type Books } from "@/lib/vaad/model";
import { money } from "@/lib/vaad/texts";

/** The building's front: a lit window paid, a lowered shutter is late. Without onOpen: neighbours' version, no names or amounts. */
export default function House({ books, month, late, onOpen }: { books: Books; month: string; late: string; onOpen?: (id: string) => void }) {
  const { perFloor } = books.building;
  return (
    <section className="s-card v-house" aria-label="הדירות בבניין">
      {floors(books.accounts.filter(isCurrent), perFloor).map((floor, row) => (
        <div key={row} className="v-floor" style={{ gridTemplateColumns: `repeat(${perFloor}, minmax(0, 1fr))` }}>
          {floor.map((account, place) => {
            if (!account) return <span key={`empty${place}`} aria-hidden="true" />;
            const left = balance(books, account, month);
            const debt = owes(balance(books, account, late));
            // Neighbours see one fixed height: how many months is between the apartment and the committee.
            const height = !debt ? 0 : onOpen ? Math.min(100, 30 + unpaidMonths(books, account, late).length * 14) : 60;
            const inside = (
              <>
                <i aria-hidden="true"><i style={{ height: `${height}%` }} /></i>
                <b>{account.num}</b>
                {/* A name next to a debt is for the committee only. */}
                {onOpen && <em>{account.name.replace(/^משפחת /, "")}</em>}
                <span>{debt ? (onOpen ? money(left) : "פתוח") : owes(left) ? "טרם שולם" : "שולם"}</span>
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
      <p className="v-legend">{onOpen ? "לחיצה על חלון פותחת את הדירה. תריס מורד: יש חוב." : "חלון מואר: שולם. תריס מורד: יש חוב."}</p>
    </section>
  );
}
