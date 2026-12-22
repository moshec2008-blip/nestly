// What the page needs from wherever the books are kept. Today: the demo, in memory.
import type { Building } from "@/lib/vaad/model";

export type RecordKind = "account" | "payment" | "expense" | "project" | "project_payment" | "fault" | "fault_note" | "update" | "message" | "claim";
export type VaadRecord = { kind: RecordKind; id: string; data: Record<string, unknown>; created_by?: string | null };
export type Change = { kind: RecordKind; id: string; data: Record<string, unknown>; deleted?: boolean };
export type BuildingRow = { id: string; name: string; data: Partial<Omit<Building, "id" | "name">> };

export type Backend = {
  open(): Promise<{ canCreate: boolean; buildings: BuildingRow[] }>;
  load(buildingId: string): Promise<VaadRecord[]>;
  /** All the changes are saved together, or none of them. */
  write(buildingId: string, changes: Change[]): Promise<void>;
  createBuilding(name: string, data: BuildingRow["data"]): Promise<string>;
  saveBuilding(id: string, name: string, data: BuildingRow["data"]): Promise<void>;
};
