// A real building, opened by a resident's personal link (#d=<code>). The database decides what this link sees and may
// change (supabase/migrations/20261222000003_vaad_links.sql); here the answer is only kept until the next change.
import type { Backend, BuildingRow, Opened, VaadRecord } from "@/lib/vaad/backend";
import type { Summary } from "@/lib/vaad/model";

export type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
type Answer =
  | { role: "blocked"; me: string; num: string }
  | { role: "committee" | "neighbour"; me: string; version: string; building: BuildingRow; records: VaadRecord[]; summary?: Summary; links?: Opened["links"] };

export function createLinkBackend(rpc: Rpc, code: string, onNewCode: (code: string) => void): Backend {
  let token = code;
  let last: Answer | null = null;
  // A change is answered with the new state, so the read that follows it needs no second trip.
  let fresh = false;
  async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await rpc(name, { p_token: token, ...args });
    if (error) throw new Error(error.message);
    return data as T;
  }
  const keep = (answer: Answer | null) => {
    if (!answer) throw new Error("vaad:denied");
    last = answer;
    fresh = true;
  };
  return {
    live: true,
    async open() {
      if (!fresh || !last) {
        const answer = await call<Answer | { same: true } | null>("vaad_open", { p_version: last && last.role !== "blocked" ? last.version : null });
        if (!answer || !("same" in answer)) keep(answer as Answer | null);
      }
      fresh = false;
      const now = last!;
      if (now.role === "blocked") return { canCreate: false, buildings: [], role: now.role, me: now.me, num: now.num };
      return { canCreate: false, buildings: [now.building], role: now.role, me: now.me, summary: now.summary, links: now.links };
    },
    load: async () => (last && last.role !== "blocked" ? last.records : []),
    write: async (_id, changes) => keep(await call("vaad_write", { p_changes: changes })),
    saveBuilding: async (_id, name, data) => keep(await call("vaad_save_building", { p_name: name, p_data: data })),
    createBuilding: async () => { throw new Error("vaad:denied"); },
    async link(account) {
      const made = await call<string>("vaad_link", { p_account: account });
      if (last?.me === account) {
        token = made;
        onNewCode(made);
      }
      return made;
    },
    unlink: (account) => call("vaad_unlink", { p_account: account }),
  };
}
