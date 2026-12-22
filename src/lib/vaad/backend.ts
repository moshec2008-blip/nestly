// What the page needs from wherever the books are kept: the demo in memory, or a real building by personal link.
import type { Building, Summary } from "@/lib/vaad/model";

export type RecordKind = "account" | "payment" | "expense" | "project" | "project_payment" | "fault" | "fault_note" | "update" | "message" | "claim";
export type VaadRecord = { kind: RecordKind; id: string; data: Record<string, unknown>; created_by?: string | null };
export type Change = { kind: RecordKind; id: string; data: Record<string, unknown>; deleted?: boolean };
export type BuildingRow = { id: string; name: string; data: Partial<Omit<Building, "id" | "name">> };

export type Role = "committee" | "neighbour" | "blocked";
export type Opened = {
  canCreate: boolean;
  buildings: BuildingRow[];
  /** Only by personal link: who is looking. Without it (the demo) both sides are shown. */
  role?: Role;
  me?: string;
  num?: string;
  /** For a neighbour, who does not get the books these sums come from. */
  summary?: Summary;
  /** For the committee: which residents have a link, and when it was last opened. */
  links?: Record<string, { used: string | null }>;
};

export type Backend = {
  /** Others change it too: worth reading again while the page is open. */
  live?: boolean;
  open(): Promise<Opened>;
  load(buildingId: string): Promise<VaadRecord[]>;
  /** All the changes are saved together, or none of them. */
  write(buildingId: string, changes: Change[]): Promise<void>;
  createBuilding(name: string, data: BuildingRow["data"]): Promise<string>;
  saveBuilding(id: string, name: string, data: BuildingRow["data"]): Promise<void>;
  /** A new personal link code for a resident; the earlier one stops working. */
  link?(account: string): Promise<string>;
  unlink?(account: string): Promise<void>;
};
