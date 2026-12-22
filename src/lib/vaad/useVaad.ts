"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Backend, BuildingRow, Change, VaadRecord } from "@/lib/vaad/backend";
import { sortAccounts, type Account, type Books, type Building, type Claim, type Expense, type Fault, type FaultNote, type Message, type Payment, type Project, type ProjectPayment, type Update, SHARE_ALL } from "@/lib/vaad/model";
import { todayIso } from "@/components/simple/format";

function toBuilding(row: BuildingRow): Building {
  const month = todayIso().slice(0, 7);
  const { perFloor = 4, start = month, fees, opening = 0, payInfo = "", dueDay = 10, share } = row.data;
  return { id: row.id, name: row.name, perFloor, start, fees: fees?.length ? fees : [{ from: start, amount: 0 }], opening, payInfo, dueDay, share: { ...SHARE_ALL, ...share } };
}

function toBooks(building: Building, records: VaadRecord[]): Books {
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

export function useVaad(createBackend: () => Backend) {
  const [backend] = useState(createBackend);
  const [buildings, setBuildings] = useState<BuildingRow[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [records, setRecords] = useState<VaadRecord[]>([]);
  const [failed, setFailed] = useState(false);
  // The latest read wins: a slow older answer is dropped.
  const turnRef = useRef(0);

  const refresh = useCallback(
    async (id?: string) => {
      const turn = ++turnRef.current;
      const opened = await backend.open();
      const wanted = id ?? opened.buildings[0].id;
      const loaded = await backend.load(wanted);
      if (turn !== turnRef.current) return;
      setBuildings(opened.buildings);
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

  const row = buildings.find((item) => item.id === current);
  const books = useMemo(() => (row ? toBooks(toBuilding(row), records) : null), [row, records]);

  return {
    books,
    failed,
    buildings,
    refresh,
    /** Saves all of it together, then reads back. */
    async save(changes: Change[]) {
      if (!current) return;
      await backend.write(current, changes);
      await refresh(current);
    },
    async createBuilding(name: string, data: BuildingRow["data"], accounts: Change[]) {
      const id = await backend.createBuilding(name, data);
      await backend.write(id, accounts);
      await refresh(id);
    },
    async saveBuilding({ id, name, ...data }: Building) {
      await backend.saveBuilding(id, name, data);
      await refresh(id);
    },
  };
}

export type Vaad = ReturnType<typeof useVaad>;
