// A building read from a file (photo, PDF, Excel). The person reviews it before anything is saved.
import type { BuildingRow, Change } from "@/lib/vaad/backend";
import { monthIndex, monthOf, round2, total } from "@/lib/vaad/model";

export type FileReading = {
  name: string;
  /** Monthly dues, from this month on. */
  fee: number;
  start: string;
  /** `paid` holds only what the file shows as paid, by month. */
  residents: Array<{ num: string; name: string; phone?: string; opening?: number; paid: Record<string, number> }>;
  /** What was unclear in the file and needs a human eye. */
  check: string[];
};

export function readingBalance(reading: FileReading, resident: FileReading["residents"][number], month: string) {
  const months = Math.max(0, monthIndex(month) - monthIndex(reading.start) + 1);
  return round2((resident.opening ?? 0) + months * reading.fee - total(Object.values(resident.paid), (amount) => amount));
}

export function readingChanges(reading: FileReading, id: () => string): { data: BuildingRow["data"]; changes: Change[] } {
  const changes = reading.residents.flatMap((resident): Change[] => {
    const account = id();
    const { num, name, phone, opening, paid } = resident;
    return [
      { kind: "account", id: account, data: { unit: account, num, name, phone, opening, start: reading.start } },
      ...Object.entries(paid)
        .filter(([, amount]) => amount > 0)
        // Tables like these say which month was paid, not on which day.
        .map(([month, amount]): Change => ({ kind: "payment", id: id(), data: { account, amount, date: `${month}-01`, how: "מהקובץ" } })),
    ];
  });
  return { data: { perFloor: 4, start: reading.start, fees: [{ from: reading.start, amount: reading.fee }], opening: 0, payInfo: "" }, changes };
}

/** Fictional result shown in the open demo, where no file is ever sent anywhere. */
export function sampleReading(month: string): FileReading {
  const now = monthIndex(month);
  const months = [3, 2, 1, 0].map((back) => monthOf(now - back));
  const paid = (...amounts: number[]) => Object.fromEntries(amounts.map((amount, i) => [months[i], amount]));
  return {
    name: "רחוב לדוגמה 7",
    fee: 200,
    start: months[0],
    residents: [
      { num: "1", name: "משפחת ישראלי", paid: paid(200, 200, 200, 200) },
      { num: "2", name: "משפחת אלמוני", paid: paid(200, 200, 200) },
      { num: "3", name: "משפחת פלוני", paid: paid(200, 200, 200, 200) },
      { num: "4", name: "משפחת דוגמה", paid: paid(200, 0, 0) },
      { num: "5", name: "משפחת הדגמה", paid: paid(200, 200, 200, 200) },
      { num: "6", name: "משפחת ניסיון", opening: 150, paid: paid(200, 200, 200, 200) },
    ],
    check: ["דירה 6: ליד השם רשום 150. נרשם כחוב קודם, כדאי לוודא."],
  };
}
