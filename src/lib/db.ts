import Dexie, { type Table } from "dexie";

export interface CachedReservation {
  id: string;
  access_code: string;
  service_name: string;
  reservation_date: string;
  slot_start: string;
  slot_end: string;
  quantity: number;
  entries_used: number;
  status: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  customer_name: string | null;
  branch_name: string | null;
}

export interface PendingExit {
  id?: number; // auto-increment
  access_code: string;
  scanned_by: string | null;
  created_at: string;
  checkout_time?: string | null;
}

export interface PendingEntry {
  id?: number; // auto-increment
  access_code: string;
  entries_count: number;
  scanned_by: string | null;
  created_at: string;
}

class LectorDB extends Dexie {
  reservations!: Table<CachedReservation, string>;
  pendingEntries!: Table<PendingEntry, number>;
  pendingExits!: Table<PendingExit, number>;

  constructor() {
    super("poi-lector");
    this.version(2).stores({
      reservations: "id, access_code, reservation_date, status",
      pendingEntries: "++id, access_code",
    });
    this.version(3).stores({
      reservations: "id, access_code, reservation_date, status",
      pendingEntries: "++id, access_code",
      pendingExits: "++id, access_code",
    });
  }
}

export const db = new LectorDB();
