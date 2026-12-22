"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Backend, BuildingRow, Change, Opened, VaadRecord } from "@/lib/vaad/backend";
import { sortAccounts, type Account, type Books, type Building, type Claim, type Expense, type Fault, type FaultNote, type Message, type Payment, type Project, type ProjectPayment, type Update, SHARE_ALL } from "@/lib/vaad/model";
import { todayIso } from "@/components/simple/format";

export function toBuilding(row: BuildingRow): Building {
  const month = todayIso().slice(0, 7);
  const { perFloor = 4, start = month, fees, opening = 0, payInfo = "", dueDay = 10, share } = row.data;
  return { id: row.id, name: row.name, perFloor, start, fees: fees?.length ? fees : [{ from: start, amount: 0 }], opening, payInfo, dueDay, share: { ...SHARE_ALL, ...share } };
}

export function toBooks(building: Building, records: VaadRecord[]): Books {
  const pick = <T,>(kind: VaadRecord["kind"]) =>
    records.filter((record) => record.kind === kind).map((record) => ({ ...record.data, id: record.id }) as T);
  const newest = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
  return {
    building,
    accounts: sortAccounts(pick<Account>("account")),
    payments: pick<Payment>("payment"),
    expenses: pick<Expense>("expense").sort(newest),
    projects: pick<Project>("project").sort(newest),
    projectPayments: pick<ProjectPayment>("project_payment"),
    faults: pick<Fault>("fault").sort(newest),
    faultNotes: pick<FaultNote>("fault_note"),
    updates: pick<Update>("update").sort(newest),
    claims: pick<Claim>("claim"),
    messages: pick<Message>("message").sort((a, b) => a.at.localeCompare(b.at)),
  };
}

/** An item as it is stored. */
export function change<T extends { id: string }>(kind: Change["kind"], item: T, deleted = false): Change {
  const { id, ...data } = item;
  return { kind, id, data, ...(deleted ? { deleted } : {}) };
}

const REASONS: Record<string, string> = {
  "vaad:last_committee": "חייב להישאר לפחות חבר ועד אחד.",
  "vaad:denied": "אין הרשאה לשינוי הזה. אולי הקישור הוחלף.",
  "vaad:limit": "נשלחו היום יותר מדי דיווחים. אפשר להמשיך מחר.",
  "vaad:invalid": "אחד הפרטים לא תקין, ולכן לא נשמר.",
};

export function useVaad(createBackend: () => Backend, onError?: (text: string) => void) {
  const [backend] = useState(createBackend);
  const [opened, setOpened] = useState<Opened | null>(null);
  const buildings = useMemo<BuildingRow[]>(() => opened?.buildings ?? [], [opened]);
  const [current, setCurrent] = useState<string | null>(null);
  const [records, setRecords] = useState<VaadRecord[]>([]);
  const [failed, setFailed] = useState(false);
  // The latest read wins: a slow older answer is dropped.
  const turnRef = useRef(0);

  const refresh = useCallback(
    async (id?: string) => {
      const turn = ++turnRef.current;
      const opened = await backend.open().catch((error: Error) => {
        // The link was replaced or cancelled: what is on the screen is no longer this person's to see.
        if (error.message === "vaad:denied") { setOpened(null); setRecords([]); setFailed(true); }
        throw error;
      });
      const wanted = id ?? opened.buildings[0]?.id ?? "";
      const loaded = await backend.load(wanted);
      if (turn !== turnRef.current) return;
      setOpened(opened);
      setCurrent(wanted);
      setRecords(loaded);
      setFailed(false);
    },
    [backend]
  );

  useEffect(() => {
    const first = window.setTimeout(() => void refresh().catch(() => setFailed(true)), 0);
    return () => window.clearTimeout(first);
  }, [refresh]);

  // Somebody else may have written meanwhile: read again on return to the page, and now and then while it is open.
  useEffect(() => {
    if (!backend.live) return;
    const look = () => { if (document.visibilityState === "visible") void refresh().catch(() => {}); };
    const timer = window.setInterval(look, 30_000);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [backend, refresh]);

  /** Every change goes through here: a failure is always said, also where nobody waits for the answer. */
  function tell<T>(work: () => Promise<T>): Promise<T> {
    const before = { opened, records };
    // A read that began before this change must not bring back the old state.
    turnRef.current += 1;
    const run = work().catch((error: Error) => {
      setOpened(before.opened);
      setRecords(before.records);
      onError?.(REASONS[error.message] ?? "לא נשמר. כדאי לבדוק את החיבור ולנסות שוב.");
      void refresh().catch(() => {});
      throw error;
    });
    run.catch(() => {});
    return run;
  }

  const row = buildings.find((item) => item.id === current);
  const books = useMemo(() => (row ? toBooks(toBuilding(row), records) : null), [row, records]);

  return {
    books,
    failed,
    buildings,
    refresh,
    opened,
    live: Boolean(backend.live),
    /** Saves all of it together, then reads back. */
    save(changes: Change[]) {
      return tell(async () => {
        if (!current) return;
        // Shown at once; the answer from the server then replaces it, and a failure takes it back.
        const touched = new Set(changes.map((item) => `${item.kind}/${item.id}`));
        setRecords([...records.filter((item) => !touched.has(`${item.kind}/${item.id}`)), ...changes.filter((item) => !item.deleted)]);
        await backend.write(current, changes);
        await refresh(current);
      });
    },
    /** A resident's personal link. null in the demo, which has none. */
    link: backend.link && ((account: string) => tell(async () => {
      const code = await backend.link!(account);
      await refresh(current ?? undefined);
      return code;
    })),
    unlink: backend.unlink && ((account: string) => tell(async () => {
      await backend.unlink!(account);
      await refresh(current ?? undefined);
    })),
    async createBuilding(name: string, data: BuildingRow["data"], accounts: Change[]) {
      const id = await backend.createBuilding(name, data);
      await backend.write(id, accounts);
      await refresh(id);
    },
    saveBuilding({ id, name, ...data }: Building) {
      return tell(async () => {
        setOpened((now) => now && { ...now, buildings: now.buildings.map((item) => (item.id === id ? { id, name, data } : item)) });
        await backend.saveBuilding(id, name, data);
        await refresh(id);
      });
    },
  };
}

export type Vaad = ReturnType<typeof useVaad>;
