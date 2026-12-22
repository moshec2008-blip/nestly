// The database side of /216, against a real local Postgres: . e2e/vaad-db.sh ; npx vitest run src/lib/vaad/sql.test.ts
// Skipped where there is none.
import { execFileSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";
import type { Change, VaadRecord } from "@/lib/vaad/backend";
import { createLinkBackend, type Rpc } from "@/lib/vaad/linkBackend";
import { lateMonth, monthIndex, monthOf, neighbourSummary, type Account } from "@/lib/vaad/model";
import { toBooks, toBuilding } from "@/lib/vaad/useVaad";

const DB = process.env.VAAD_DB;
const psql = (sql: string) => execFileSync("psql", [DB!, "-qtA", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: 1e8 }).trim();
const lit = (value: unknown) => (value === null || value === undefined ? "null" : `'${(typeof value === "string" ? value : JSON.stringify(value)).replace(/'/g, "''")}'`);
const rpc: Rpc = async (name, args) => {
  try {
    const out = psql(`set role anon; select to_json(public.${name}(${Object.entries(args).map(([key, value]) => `${key} => ${lit(value)}`).join(", ")}));`);
    return { data: out ? JSON.parse(out) : null, error: null };
  } catch (error) {
    return { data: null, error: { message: /ERROR:\s+(.*)/.exec(String((error as { stderr: string }).stderr))?.[1] ?? "?" } };
  }
};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
const month = today.slice(0, 7);
const ago = (n: number) => monthOf(monthIndex(month) - n);

function building(data: object, records: VaadRecord[]) {
  const id = psql(`insert into public.vaad_buildings (name, data) values ('בדיקה', ${lit(data)}) returning id`);
  if (records.length) psql(`insert into public.vaad_records (building_id, kind, id, data) select '${id}', r->>'kind', r->>'id', r->'data' from jsonb_array_elements(${lit(records)}::jsonb) r`);
  return id;
}
const linkFor = (id: string, account: string) => psql(`select nestly_private.vaad_new_link('${id}', '${account}')`);
const open = (token: string) => createLinkBackend(rpc, token, () => {});
const account = (n: number, data: object = {}): VaadRecord => ({ kind: "account", id: `a${n}`, data: { unit: `a${n}`, num: String(n), name: `דייר ${n}`, start: ago(3), access: true, phone: `050-000-00${10 + n}`, ...data } });

describe.skipIf(!DB)("vaad database", () => {
  let id = "", chair = "", four = "";
  const FEES = { start: ago(3), fees: [{ from: ago(3), amount: 250 }], opening: 777, payInfo: "העברה", share: {} };
  beforeAll(() => {
    id = building(FEES, [
      account(1, { committee: true, listed: true }), account(4, { landlordPhone: "secret-landlord" }), account(5), account(6, { access: false }), account(7, { end: ago(1), access: true }),
      { kind: "payment", id: "p5", data: { account: "a5", amount: 123, date: `${month}-01`, how: "מזומן" } },
      { kind: "expense", id: "e1", data: { amount: 50, date: `${month}-01`, category: "ניקיון", note: "סוד" } },
      { kind: "message", id: "m5", data: { account: "a5", from: "resident", text: "פרטי של חמש", at: `${today}T08:00:00` } },
      { kind: "message", id: "m4", data: { account: "a4", from: "committee", text: "לדירה ארבע", at: `${today}T08:00:00` } },
      { kind: "fault", id: "f1", data: { title: "נורה", date: today, urgent: false, handler: "", status: "open", reporter: "דירה 5" } },
    ]);
    chair = linkFor(id, "a1");
    four = linkFor(id, "a4");
  });
  const write = (token: string, ...changes: Change[]) => rpc("vaad_write", { p_token: token, p_changes: changes }).then((r) => r.error?.message ?? "ok");
  const stored = (kind: string, record: string) => JSON.parse(psql(`select data from public.vaad_records where building_id = '${id}' and kind = '${kind}' and id = '${record}'`) || "null");

  it("keeps the tables and the inner functions closed", () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["buildings", "records", "links", "log"]) {
        for (const verb of ["select * from", "delete from"]) expect(() => psql(`set role ${role}; ${verb} public.vaad_${table}`), table).toThrow(/permission denied/);
      }
      expect(() => psql(`set role ${role}; select nestly_private.vaad_new_link('${id}', 'a1')`)).toThrow(/permission denied/);
      expect(() => psql(`set role ${role}; select nestly_private.vaad_summary('${id}')`)).toThrow(/permission denied/);
    }
  });

  it("opens nothing without the right link", async () => {
    for (const token of ["", "x".repeat(64), four.slice(0, -1), "' or 1=1 --"]) expect((await rpc("vaad_open", { p_token: token })).data).toBeNull();
    expect(await write("x".repeat(64), { kind: "update", id: "u", data: { title: "x", text: "", date: today } })).toBe("vaad:denied");
    expect(psql("select count(*) from public.vaad_links where token_hash = " + lit(four))).toBe("0");
  });

  it("shows a neighbour only their own and what was opened", async () => {
    const answer = JSON.stringify((await rpc("vaad_open", { p_token: four })).data);
    expect(answer).toContain("לדירה ארבע");
    expect(answer).toContain("050-000-0011"); // agreed to be listed
    for (const secret of ["פרטי של חמש", "דייר 5", "050-000-0015", "דייר 6", "דייר 7", "סוד", "\"p5\"", "opening", "reporter", "links"]) expect(answer, secret).not.toContain(secret);
  });

  it("shows only messages when the committee closes everything, and nothing to a blocked resident", async () => {
    const set = (share: object) => rpc("vaad_save_building", { p_token: chair, p_name: "בדיקה", p_data: { ...FEES, share } });
    expect((await set({ open: false })).error).toBeNull();
    const closed = (await rpc("vaad_open", { p_token: four })).data as { records: VaadRecord[]; summary: unknown; building: { data: object } };
    expect(closed.records.map((r) => r.kind).sort()).toEqual(["account", "message"]);
    expect(closed.summary).toEqual({ overview: null, cash: null, projects: null });
    expect(JSON.stringify(closed.building)).not.toMatch(/fees|payInfo/);
    expect(await write(four, { kind: "fault", id: "nf", data: { title: "x" } })).toBe("vaad:denied");
    await set({});
    const blocked = linkFor(id, "a6");
    expect((await rpc("vaad_open", { p_token: blocked })).data).toEqual({ role: "blocked", me: "a6", num: "6" });
    expect(await write(blocked, { kind: "message", id: "b", data: { text: "x" } })).toBe("vaad:denied");
    expect((await rpc("vaad_open", { p_token: linkFor(id, "a7") })).data).toBeNull(); // moved out
  });

  it("refuses what a neighbour may not change", async () => {
    const pay = { account: "a4", amount: 5000, date: today, how: "מזומן" };
    const tries: Change[] = [
      { kind: "payment", id: "hack", data: pay }, { kind: "payment", id: "p5", data: pay, deleted: true }, { kind: "expense", id: "e1", data: {}, deleted: true },
      { kind: "account", id: "a5", data: { phone: "1" } }, { kind: "account", id: "a99", data: account(9, { committee: true }).data }, { kind: "update", id: "u", data: { title: "x", text: "", date: today } },
      { kind: "claim", id: "c", data: { ...pay, amount: -5 } }, { kind: "claim", id: "c", data: { ...pay, amount: "5" } }, { kind: "message", id: "m5", data: { text: "x" } }, { kind: "message", id: "m4", data: {}, deleted: true },
      { kind: "fault", id: "f1", data: { title: "x", status: "done" } }, { kind: "fault", id: "f9", data: { title: "x", photo: "javascript:alert(1)" } }, { kind: "fault_note", id: "n", data: { fault: "none", text: "x" } },
      { kind: "account", id: "a4", data: { phone: "<b>" } }, { kind: "project", id: "x", data: { name: "x", amount: 1, date: today } },
    ];
    for (const item of tries) expect(await write(four, item), JSON.stringify(item)).toBe("vaad:denied");
    for (const [name, args] of [["vaad_link", { p_account: "a1" }], ["vaad_unlink", { p_account: "a5" }], ["vaad_save_building", { p_name: "x", p_data: {} }]] as const) {
      expect((await rpc(name, { p_token: four, ...args })).error?.message).toBe("vaad:denied");
    }
    // One bad change takes the good one with it.
    expect(await write(four, { kind: "message", id: "good", data: { text: "שלום" } }, tries[0])).toBe("vaad:denied");
    expect(stored("message", "good")).toBeNull();
  });

  it("signs a neighbour's own words with the right apartment, whatever was sent", async () => {
    expect(await write(four,
      { kind: "message", id: "n1", data: { account: "a5", from: "committee", text: " שלום ", at: "1999", seen: true } },
      { kind: "claim", id: "n2", data: { account: "a5", amount: 250, date: today, how: "העברה" } },
      { kind: "fault", id: "n3", data: { title: "מעקה", status: "done", reporter: "הוועד", urgent: true } },
      { kind: "fault_note", id: "n4", data: { fault: "n3", by: "הוועד", text: "רופף" } },
      { kind: "account", id: "a4", data: { committee: true, opening: -9999, name: "אחר", phone: "050-000-0099", listed: true } },
      { kind: "message", id: "m4", data: { text: "שונה" } })).toBe("ok");
    expect(stored("message", "n1")).toMatchObject({ account: "a4", from: "resident", text: "שלום" });
    expect(stored("message", "n1").seen).toBeUndefined();
    expect(stored("claim", "n2").account).toBe("a4");
    expect(stored("fault", "n3")).toMatchObject({ status: "open", reporter: "דירה 4", urgent: false });
    expect(stored("fault_note", "n4").by).toBe("דירה 4");
    expect(stored("account", "a4")).toEqual({ ...account(4, { landlordPhone: "secret-landlord" }).data, phone: "050-000-0099", listed: true });
    expect(stored("message", "m4")).toMatchObject({ text: "לדירה ארבע", seen: true });
    expect(await write(four, { kind: "claim", id: "n5", data: { amount: 1, date: today, how: "העברה" } })).toBe("vaad:denied"); // one at a time
    expect(await write(four, { kind: "claim", id: "n2", data: {}, deleted: true })).toBe("ok");
  });

  it("shows of several numbers only those that were agreed", async () => {
    const phones = [{ phone: "050-000-0041", of: "wife", listed: true, extra: "x" }, { phone: "050-000-0042", of: "home" }];
    expect(await write(four, { kind: "account", id: "a4", data: { phone: "050-000-0099", phoneOf: "husband", listed: false, phones } })).toBe("ok");
    expect(stored("account", "a4").phones).toEqual([{ phone: "050-000-0041", of: "wife", listed: true }, { phone: "050-000-0042", of: "home", listed: false }]);
    const five = linkFor(id, "a5");
    const answer = (await rpc("vaad_open", { p_token: five })).data as { records: VaadRecord[] };
    expect(answer.records.find((r) => r.id === "a4")?.data).toEqual({ unit: "a4", num: "4", name: "דייר 4", phones: [{ phone: "050-000-0041", of: "wife", listed: true }] });
    expect(JSON.stringify(answer)).not.toMatch(/0099|0042/);
    for (const bad of [[{ phone: "<b>" }], [{ phone: "1", of: "x" }], [1], {}, Array(4).fill({ phone: "1" })]) {
      expect(await write(four, { kind: "account", id: "a4", data: { phones: bad } }), JSON.stringify(bad)).toBe("vaad:denied");
    }
    expect(await write(chair, account(5, { phones: [{ phone: "<b>" }] }) as Change)).not.toBe("ok");
    psql(`delete from public.vaad_links where building_id = '${id}' and account_id = 'a5'`);
  });

  it("lets the committee work, refuses broken data, and never leaves the building without a committee", async () => {
    expect(await write(chair, { kind: "payment", id: "ok1", data: { account: "a4", amount: 250, date: today, how: "מזומן" } })).toBe("ok");
    for (const data of [{ account: "a4", amount: "250", date: today }, { account: "a4", amount: 1e9, date: today }, { account: "a4", amount: 1, date: "2026-1-1" }]) {
      expect(await write(chair, { kind: "payment", id: "bad", data })).toBe("vaad:invalid");
    }
    expect(await write(chair, account(2, { start: "x" }) as Change)).toBe("vaad:invalid");
    expect(await write(chair, account(1, { committee: false }) as Change)).toBe("vaad:last_committee");
    expect(await write(chair, account(1, { committee: true, end: month }) as Change)).toBe("vaad:last_committee");
    expect((await rpc("vaad_unlink", { p_token: chair, p_account: "a1" })).error?.message).toBe("vaad:denied");
    expect(psql(`select was->>'text' from public.vaad_log where building_id = '${id}' and record_id = 'm4' limit 1`)).toBe("לדירה ארבע");
  });

  it("replaces and cancels links at once, and answers cheaply when nothing changed", async () => {
    let own = "";
    const backend = createLinkBackend(rpc, chair, (code) => { own = code; });
    expect((await backend.open()).role).toBe("committee");
    const five = await backend.link!("a5");
    expect((await open(five).open()).me).toBe("a5");
    const again = await backend.link!("a5");
    await expect(open(five).open()).rejects.toThrow("vaad:denied");
    await backend.unlink!("a5");
    await expect(open(again).open()).rejects.toThrow("vaad:denied");
    chair = await backend.link!("a1");
    expect(own).toBe(chair);
    expect((await backend.open()).role).toBe("committee"); // goes on with the new code
    const first = (await rpc("vaad_open", { p_token: four })).data as { version: string };
    expect((await rpc("vaad_open", { p_token: four, p_version: first.version })).data).toEqual({ same: true });
  });

  it("stops a flood", async () => {
    const flood = (n: number) => Array.from({ length: 50 }, (_, i): Change => ({ kind: "message", id: `x${n}-${i}`, data: { text: "x" } }));
    expect(await write(four, ...flood(1))).toBe("ok");
    expect(await write(four, ...flood(2))).toBe("vaad:limit");
  });

  it("works out the same sums as the app", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const date = (back: number) => `${ago(rnd(back))}-${String(1 + rnd(28)).padStart(2, "0")}`;
    for (let round = 0; round < 60; round += 1) {
      const records: VaadRecord[] = [];
      for (let n = 1; n <= 1 + rnd(9); n += 1) {
        const start = rnd(12) - 1;
        records.push(account(n, {
          start: ago(start), opening: rnd(3) ? 0 : rnd(900) - 300, unit: `u${rnd(3) ? n : 1}`,
          ...(rnd(4) ? {} : { end: ago(rnd(start + 2)) }), ...(rnd(5) ? {} : { joined: String(n + 20) }), ...(rnd(4) ? {} : { fees: [{ from: ago(6), amount: 100 + rnd(300) }, ...(rnd(2) ? [{ from: ago(2), amount: null }] : [])] }),
          ...(rnd(4) ? {} : { part: { [ago(rnd(3))]: rnd(250) } }),
        }));
        for (let p = 0; p < rnd(8); p += 1) records.push({ kind: "payment", id: `p${n}-${p}`, data: { account: `a${n}`, amount: rnd(3) ? 250 : rnd(50000) / 100, date: date(8), how: "מזומן", ...(rnd(4) ? {} : { old: true }) } });
      }
      for (let j = 0; j < rnd(3); j += 1) {
        records.push({ kind: "project", id: `j${j}`, data: { name: `גבייה ${j}`, amount: 100 * (1 + rnd(9)), date: `${ago(j)}-01`, payer: "resident" } });
        for (let p = 0; p < rnd(6); p += 1) records.push({ kind: "project_payment", id: `jp${j}-${p}`, data: { project: `j${j}`, unit: `u${1 + rnd(8)}`, amount: rnd(500), date: date(3), how: rnd(4) ? "מזומן" : "פטור" } });
      }
      for (let e = 0; e < rnd(5); e += 1) records.push({ kind: "expense", id: `e${e}`, data: { amount: rnd(200000) / 100, date: date(4), category: "x", note: "", ...(rnd(3) ? {} : { project: `j${rnd(3)}` }) } });
      const data = {
        start: ago(11), opening: rnd(2) ? 0 : rnd(5000), dueDay: 1 + rnd(28), fees: [{ from: ago(11), amount: 250 }, ...(rnd(2) ? [{ from: ago(rnd(5)), amount: 275.5 }] : [])],
        share: { overview: ["none", "totals", "apartments", "names"][rnd(4)], cash: rnd(4) > 0, projects: rnd(4) > 0 },
      };
      const row = building(data, records);
      const books = toBooks(toBuilding({ id: row, name: "x", data: data as never }), records);
      const mine = neighbourSummary(books, month, lateMonth(books.building, today));
      const theirs = JSON.parse(psql(`select nestly_private.vaad_summary('${row}')`));
      const sort = (s: typeof mine) => ({ ...s, overview: s.overview && { ...s.overview, house: s.overview.house && [...s.overview.house].sort((a, b) => Number(a.num) - Number(b.num)) } });
      expect(sort(theirs), JSON.stringify({ round, data, accounts: books.accounts.map((a: Account) => [a.num, a.start, a.end]) })).toEqual(sort(mine));
    }
  }, 60_000);
});
