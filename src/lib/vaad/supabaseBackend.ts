// The committee's books in Supabase, in tables of their own. Not wired to the page yet.
import { getSupabase } from "@/lib/supabase/client";
import type { Backend, BuildingRow, VaadRecord } from "@/lib/vaad/backend";

export type Member = { id: string; email: string; user_id: string | null; display_name: string | null; role: "owner" | "member" };

export type CommitteeBackend = Backend & {
  members(buildingId: string): Promise<Member[]>;
  invite(buildingId: string, email: string): Promise<void>;
  removeMember(memberId: string): Promise<void>;
};

/** The tables are not in the database yet. */
export class VaadUnavailable extends Error {}

const PAGE = 1000;

function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  // PGRST202 / PGRST205: no such function / table.
  if (error.code === "PGRST202" || error.code === "PGRST205") throw new VaadUnavailable(error.message);
  throw new Error(error.message);
}

export async function claimVaad(): Promise<{ buildings: number; canCreate: boolean }> {
  const { data, error } = await getSupabase().rpc("vaad_claim");
  check(error);
  const row = (Array.isArray(data) ? data[0] : data) as { buildings: number; can_create: boolean } | undefined;
  return { buildings: row?.buildings ?? 0, canCreate: row?.can_create ?? false };
}

export const supabaseBackend: CommitteeBackend = {
  async open() {
    const access = await claimVaad();
    if (!access.buildings) return { canCreate: access.canCreate, buildings: [] };
    const { data, error } = await getSupabase().from("vaad_buildings").select("id, name, data").order("name");
    check(error);
    return { canCreate: access.canCreate, buildings: (data ?? []) as BuildingRow[] };
  },
  async load(buildingId) {
    const supabase = getSupabase();
    // The server returns at most 1000 rows a time: read on until a short page, so no payment is missed.
    const records: VaadRecord[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("vaad_records").select("kind, id, data, created_by")
        .eq("building_id", buildingId).eq("deleted", false)
        .order("kind").order("id").range(from, from + PAGE - 1);
      check(error);
      records.push(...((data ?? []) as VaadRecord[]));
      if ((data ?? []).length < PAGE) break;
    }
    return records;
  },
  async members(buildingId) {
    const { data, error } = await getSupabase()
      .from("vaad_members").select("id, email, user_id, display_name, role").eq("building_id", buildingId).order("created_at");
    check(error);
    return (data ?? []) as Member[];
  },
  async write(buildingId, changes) {
    if (!changes.length) return;
    const rows = changes.map(({ kind, id, data, deleted }) => ({ building_id: buildingId, kind, id, data, deleted: deleted ?? false }));
    const { error } = await getSupabase().from("vaad_records").upsert(rows, { onConflict: "building_id,kind,id" });
    check(error);
  },
  async createBuilding(name, data) {
    const result = await getSupabase().rpc("vaad_create_building", { p_name: name, p_data: data });
    check(result.error);
    return result.data as string;
  },
  async saveBuilding(id, name, data) {
    const result = await getSupabase().from("vaad_buildings").update({ name, data }).eq("id", id).select("id");
    check(result.error);
    if (!result.data?.length) throw new Error("not saved");
  },
  async invite(buildingId, email) {
    const { error } = await getSupabase().from("vaad_members").insert({ building_id: buildingId, email });
    // 23505: already invited, which is what was asked for.
    if (error?.code !== "23505") check(error);
  },
  async removeMember(memberId) {
    const result = await getSupabase().from("vaad_members").delete().eq("id", memberId).select("id");
    check(result.error);
    if (!result.data?.length) throw new Error("not removed");
  },
};
