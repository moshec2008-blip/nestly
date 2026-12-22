import type { ReactNode } from "react";
import { balance, floors, isCurrent, owes, unpaidMonths, windows, type Books, type Summary } from "@/lib/vaad/model";
import { money } from "@/lib/vaad/texts";

function Front<T extends { num: string }>({ apartments, perFloor, legend, children }: { apartments: T[]; perFloor: number; legend: string; children: (apartment: T) => ReactNode }) {
  return (
    <section className="s-card v-house" aria-label="הדירות בבניין">
      {floors(apartments, perFloor).map((floor, row) => (
        <div key={row} className="v-floor" style={{ gridTemplateColumns: `repeat(${perFloor}, minmax(0, 1fr))` }}>
          {floor.map((apartment, place) => (apartment ? children(apartment) : <span key={`empty${place}`} aria-hidden="true" />))}
        </div>
      ))}
      <p className="v-legend">{legend}</p>
    </section>
  );
}

const Window = ({ height }: { height: number }) => <i aria-hidden="true"><i style={{ height: `${height}%` }} /></i>;

const family = (name: string) => name.replace(/^משפחת /, "");
const joinedTo = (num: string) => `מחובר ל־${num}`;
const paid = (left = 0) => (owes(-left) ? `זכות ${money(-left)}` : "שולם");

/** The building's front, for the committee: a lit window paid, a lowered shutter is late. */
export default function House({ books, month, late, onOpen }: { books: Books; month: string; late: string; onOpen: (id: string) => void }) {
  return (
    <Front apartments={windows(books.accounts.filter(isCurrent))} perFloor={books.building.perFloor} legend="לחיצה על חלון פותחת את הדירה. תריס מורד: יש חוב.">
      {(account) => {
        const left = balance(books, account, month);
        const debt = owes(balance(books, account, late));
        return (
          <button key={account.num} type="button" className="v-window" data-debt={debt ? "true" : undefined} onClick={() => onOpen(account.id)}>
            <Window height={debt ? Math.min(100, 30 + unpaidMonths(books, account, late).length * 14) : 0} />
            <b>{account.num}</b>
            <em>{family(account.name)}</em>
            <span>{account.main ? joinedTo(account.main) : debt ? money(left) : owes(left) ? "טרם שולם" : paid(left)}</span>
          </button>
        );
      }}
    </Front>
  );
}

const STATE = { debt: "פתוח", open: "טרם שולם", paid: "שולם" };

/** For neighbours: names and amounts only if the committee opened them, and one height for every debt. */
export function NeighbourHouse({ house, perFloor }: { house: NonNullable<NonNullable<Summary["overview"]>["house"]>; perFloor: number }) {
  const apartments = windows(house).sort((a, b) => a.num.localeCompare(b.num, "he", { numeric: true }));
  return (
    <Front apartments={apartments} perFloor={perFloor} legend="חלון מואר: שולם. תריס מורד: יש חוב.">
      {(item) => (
        <div key={item.num} className="v-window" data-debt={item.state === "debt" ? "true" : undefined}>
          <Window height={item.state === "debt" ? 60 : 0} />
          <b>{item.num}</b>
          {item.name && <em>{family(item.name)}</em>}
          <span>{item.main ? joinedTo(item.main) : item.state === "debt" && item.amount !== undefined ? money(item.amount) : item.state === "paid" ? paid(item.amount) : STATE[item.state]}</span>
        </div>
      )}
    </Front>
  );
}
