import { db, type CachedReservation, type PendingExit } from "@/lib/db";
import { lectorFetch } from "@/lib/api";
import { getPeruDateStr } from "@/lib/peru-time";

let _syncing = false;
let _lastSyncAt: string | null = null;
const _listeners = new Set<() => void>();

export function onSyncChange(fn: () => void) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

function notify() {
  _listeners.forEach((fn) => fn());
}

export function isSyncing() {
  return _syncing;
}

export function getLastSyncAt() {
  return _lastSyncAt;
}

export async function getPendingCount(): Promise<number> {
  const entries = await db.pendingEntries.count();
  const exits = await db.pendingExits.count();
  return entries + exits;
}

/**
 * Sync today's reservations from server to IndexedDB.
 * Replaces all cached reservations with fresh server data.
 */
export async function syncTodayReservations(): Promise<number> {
  if (!navigator.onLine) return 0;

  _syncing = true;
  notify();

  try {
    const data = await lectorFetch<{
      success: boolean;
      reservations: CachedReservation[];
    }>("/sync", {});

    if (data.reservations && data.reservations.length > 0) {
      // Upsert all reservations (preserves local modifications for pending entries)
      for (const r of data.reservations) {
        await db.reservations.put({
          id: r.id,
          access_code: r.access_code,
          service_name: r.service_name,
          reservation_date: r.reservation_date,
          slot_start: typeof r.slot_start === "string" ? r.slot_start.slice(0, 5) : r.slot_start,
          slot_end: typeof r.slot_end === "string" ? r.slot_end.slice(0, 5) : r.slot_end,
          quantity: r.quantity,
          entries_used: r.entries_used,
          status: r.status,
          checked_in_at: r.checked_in_at,
          checked_out_at: r.checked_out_at ?? null,
          customer_name: r.customer_name,
          branch_name: r.branch_name ?? null,
        });
      }
    }

    _lastSyncAt = new Date().toISOString();
    return data.reservations?.length ?? 0;
  } catch {
    // Offline or server error — silent fail
    return 0;
  } finally {
    _syncing = false;
    notify();
  }
}

/**
 * Upload pending offline entries to the server.
 * Processes one at a time, removes from IndexedDB on success.
 */
export async function syncPendingEntries(): Promise<number> {
  if (!navigator.onLine) return 0;

  const pending = await db.pendingEntries.toArray();
  if (pending.length === 0) return 0;

  _syncing = true;
  notify();

  let synced = 0;

  for (const entry of pending) {
    try {
      const data = await lectorFetch<{
        success: boolean;
        entries_used: number;
        is_complete: boolean;
        checked_in_at: string;
      }>("/entry", {
        access_code: entry.access_code,
        entries_count: entry.entries_count,
        scanned_by: entry.scanned_by,
      });

      if (data.success) {
        // Remove from pending
        if (entry.id) await db.pendingEntries.delete(entry.id);

        // Update local reservation with server state
        const cached = await db.reservations
          .where("access_code")
          .equals(entry.access_code)
          .first();
        if (cached) {
          await db.reservations.put({
            ...cached,
            entries_used: data.entries_used,
            status: data.is_complete ? "completed" : cached.status,
            checked_in_at: data.checked_in_at ?? cached.checked_in_at,
          });
        }

        synced++;
      }
    } catch {
      // Server error for this entry — skip, retry later
      break;
    }
  }

  _syncing = false;
  notify();
  return synced;
}

/**
 * Upload pending offline exits to the server.
 */
export async function syncPendingExits(): Promise<number> {
  if (!navigator.onLine) return 0;

  const pending = await db.pendingExits.toArray();
  if (pending.length === 0) return 0;

  _syncing = true;
  notify();

  let synced = 0;

  for (const exit of pending) {
    try {
      const data = await lectorFetch<{
        success: boolean;
        checked_out_at: string;
      }>("/exit", {
        access_code: exit.access_code,
        scanned_by: exit.scanned_by,
        checkout_time: exit.checkout_time || null,
      });

      if (data.success) {
        if (exit.id) await db.pendingExits.delete(exit.id);

        const cached = await db.reservations
          .where("access_code")
          .equals(exit.access_code)
          .first();
        if (cached) {
          await db.reservations.put({
            ...cached,
            checked_out_at: data.checked_out_at ?? cached.checked_out_at,
          });
        }

        synced++;
      }
    } catch {
      break;
    }
  }

  _syncing = false;
  notify();
  return synced;
}

/**
 * Remove reservations older than today (Peru time).
 * Keeps only today's data to save storage.
 */
export async function cleanupOldData(): Promise<number> {
  const today = getPeruDateStr();
  const old = await db.reservations
    .where("reservation_date")
    .below(today)
    .toArray();

  if (old.length > 0) {
    await db.reservations
      .where("reservation_date")
      .below(today)
      .delete();
  }

  return old.length;
}

/**
 * Full sync cycle: cleanup → sync reservations → sync pending entries.
 */
export async function runFullSync(): Promise<void> {
  await cleanupOldData();
  await syncTodayReservations();
  await syncPendingEntries();
  await syncPendingExits();
}
