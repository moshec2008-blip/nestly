// What /216 opens: the fictional demo, a resident's real building by personal link (#d=...),
// or a read-only look at real books by a shared secret link (#k=...).
// The part after # is never sent with the page request, so the code stays out of the server's logs.
import { getSupabase } from "@/lib/supabase/client";
import type { Backend, BuildingRow, VaadRecord } from "@/lib/vaad/backend";
import { createDemoBackend, memoryBackend } from "@/lib/vaad/demo";
import { createLinkBackend, type Rpc } from "@/lib/vaad/linkBackend";

type Preview = { building: Omit<BuildingRow, "id">; records: VaadRecord[] };

const inHash = (key: string) => new URLSearchParams(window.location.hash.slice(1)).get(key);
export const secretCode = () => inHash("k");
export const personalCode = () => inHash("d");
export const personalLink = (code: string) => `${window.location.origin}/216#d=${code}`;

export function createPageBackend(): Backend {
  const mine = typeof window === "undefined" ? null : personalCode();
  if (mine) return createLinkBackend(((name, args) => getSupabase().rpc(name, args)) as Rpc, mine, (code) => window.history.replaceState(null, "", personalLink(code)));
  let ready: Promise<Backend> | null = null;
  async function start(): Promise<Backend> {
    const code = secretCode();
    if (!code) return createDemoBackend();
    const { data, error } = await getSupabase().rpc("vaad_preview", { p_token: code });
    // Never fall back to the fictional building: it would look like the real one.
    if (error || !data) throw new Error(error?.message ?? "expired");
    const { building, records } = data as Preview;
    return memoryBackend([{ id: "shared", ...building }], new Map([["shared", new Map(records.map((item) => [`${item.kind}/${item.id}`, item]))]]));
  }
  const get = () => {
    ready ??= start().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };
  return {
    open: async () => (await get()).open(),
    load: async (...args) => (await get()).load(...args),
    write: async (...args) => (await get()).write(...args),
    createBuilding: async (...args) => (await get()).createBuilding(...args),
    saveBuilding: async (...args) => (await get()).saveBuilding(...args),
  };
}
