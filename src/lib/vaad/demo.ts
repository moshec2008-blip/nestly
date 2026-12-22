// Fictional building for the open demo at /vaad. Lives in this page's memory only:
// nothing is read from, or written to, a family, the server or the device.
import type { Backend, BuildingRow, Change, VaadRecord } from "@/lib/vaad/backend";
import { monthIndex, monthOf } from "@/lib/vaad/model";
import { addDays, todayIso } from "@/components/simple/format";

const NAMES = ["ארז", "ברוש", "גפן", "דקל", "הדס", "זית", "חרוב", "לימון", "אורן", "ערבה", "רימון", "שקד"];

type Store = Map<string, Map<string, VaadRecord>>;

function putRecord(store: Store, building: string, change: Change) {
  const rows = store.get(building)!;
  const key = `${change.kind}/${change.id}`;
  if (change.deleted) rows.delete(key);
  else rows.set(key, { kind: change.kind, id: change.id, data: change.data });
}

/** Works like the real thing until the page is reloaded. */
export function memoryBackend(buildings: BuildingRow[], store: Store): Backend {
  return {
    open: async () => ({ canCreate: false, buildings: buildings.map((item) => ({ ...item })) }),
    load: async (id) => [...store.get(id)!.values()],
    write: async (id, changes) => changes.forEach((change) => putRecord(store, id, change)),
    createBuilding: async (name, data) => {
      const id = `local-${buildings.length}`;
      buildings.push({ id, name, data });
      store.set(id, new Map());
      return id;
    },
    saveBuilding: async (id, name, data) => {
      buildings[buildings.findIndex((item) => item.id === id)] = { id, name, data };
    },
  };
}

export function createDemoBackend(): Backend {
  const now = monthIndex(todayIso().slice(0, 7));
  const start = monthOf(now - 5);
  const buildings: BuildingRow[] = [
    { id: "demo", name: "רחוב הדוגמה 1", data: { perFloor: 4, start, fees: [{ from: start, amount: 250 }], opening: 3200, payInfo: "מזומן, העברה או הוראת קבע" } },
  ];
  const store: Store = new Map([["demo", new Map()]]);
  const put = (building: string, change: Change) => putRecord(store, building, change);

  // How many of the six months each apartment paid. The phones are 050-000-00XX, which nobody has, and are never dialled.
  const paidMonths = [6, 6, 6, 5, 6, 6, 2, 6, 5, 6, 6, 6];
  NAMES.forEach((name, i) => {
    const renter = i === 5;
    put("demo", {
      kind: "account",
      id: `a${i + 1}`,
      data: { unit: `a${i + 1}`, num: String(i + 1), name: `משפחת ${name}`, access: i !== 9, ...(i === 0 ? { committee: true, phoneOf: "husband", phones: [{ phone: "050-000-0031", of: "wife", listed: true }] } : {}), ...([7, 10].includes(i) ? {} : { phone: `050-000-00${String(i + 11)}`, listed: [0, 1, 4, 5, 8, 11].includes(i) }), tenure: renter ? "renter" : "owner", ...(renter ? { landlord: "בעל הדירה", landlordPhone: "050-000-0099" } : {}), start },
    });
    for (let m = 0; m < paidMonths[i]; m += 1) {
      put("demo", { kind: "payment", id: `p${i + 1}-${m}`, data: { account: `a${i + 1}`, amount: 250, date: `${monthOf(now - 5 + m)}-01`, how: i % 3 ? "הוראת קבע" : "מזומן" } });
    }
  });
  for (let m = 0; m < 6; m += 1) {
    const month = monthOf(now - 5 + m);
    put("demo", { kind: "expense", id: `clean${m}`, data: { amount: 1400, date: `${month}-01`, category: "ניקיון", note: "חדר מדרגות" } });
    if (m % 2) put("demo", { kind: "expense", id: `power${m}`, data: { amount: 620, date: `${month}-01`, category: "חשמל", note: "" } });
  }
  put("demo", { kind: "project", id: "roof", data: { name: "איטום הגג", amount: 600, date: `${monthOf(now - 1)}-01`, payer: "landlord" } });
  for (let i = 1; i <= 7; i += 1) {
    put("demo", { kind: "project_payment", id: `r${i}`, data: { project: "roof", unit: `a${i}`, amount: 600, date: `${monthOf(now)}-01`, how: "העברה" } });
  }
  put("demo", { kind: "fault", id: "f1", data: { title: "נורה שרופה בלובי", date: `${monthOf(now)}-01`, urgent: false, handler: "", status: "open" } });
  put("demo", { kind: "fault", id: "f2", data: { title: "המעלית נעצרת בקומה 2", date: `${monthOf(now)}-01`, urgent: true, handler: "חברת המעליות", status: "working" } });

  put("demo", { kind: "fault_note", id: "n1", data: { fault: "f2", by: "דירה 6", text: "קרה גם הבוקר, בערך בשמונה.", seen: true, date: todayIso() } });
  put("demo", { kind: "fault_note", id: "n2", data: { fault: "f2", by: "הוועד", text: "הטכנאי הוזמן.", date: todayIso() } });
  put("demo", { kind: "update", id: "u1", data: { title: "ניקיון יסודי", text: "ביום חמישי ינקו את חדר המדרגות. נא לפנות עגלות ואופניים.", date: todayIso() } });
  put("demo", { kind: "update", id: "u2", data: { title: "איטום הגג", text: "העבודה מתחילה אחרי שכל הדירות ישלמו.", date: `${monthOf(now)}-01` } });

  put("demo", { kind: "message", id: "m1", data: { account: "a4", from: "resident", text: "שלום, אשלם את דצמבר ביום ראשון. בסדר?", at: `${addDays(todayIso(), -1)}T08:10` } });
  put("demo", { kind: "message", id: "m2", data: { account: "a7", from: "committee", text: "שלום, נשמח להסדיר את החודשים הפתוחים.", at: `${addDays(todayIso(), -1)}T08:30`, seen: true } });

  put("demo", { kind: "claim", id: "c1", data: { account: "a9", amount: 250, date: todayIso(), how: "העברה" } });

  return memoryBackend(buildings, store);
}
