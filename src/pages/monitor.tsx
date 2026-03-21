import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw, ScanLine, Users } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { lectorFetch } from "@/lib/api";
import { db, type CachedReservation } from "@/lib/db";
import { getPeruDateStr, getPeruMinutes, timeToMinutes } from "@/lib/peru-time";
import { SessionTimer } from "@/components/session-timer";
import { OfflineBadge } from "@/components/offline-badge";

function sessionColorClass(checkedInAt: string, slotEnd: string): string {
  const elapsed = (Date.now() - new Date(checkedInAt).getTime()) / 60000;
  const [eh, em] = slotEnd.split(":").map(Number);
  const endMinutes = eh * 60 + em;
  const nowMinutes = getPeruMinutes();

  if (nowMinutes > endMinutes) return "border-l-[var(--color-danger)]";
  if (elapsed > 60) return "border-l-[var(--color-danger)]";
  if (elapsed > 30) return "border-l-[var(--color-warning)]";
  return "border-l-[var(--color-success)]";
}

function isOverSlot(slotEnd: string): boolean {
  const [eh, em] = slotEnd.split(":").map(Number);
  return getPeruMinutes() > eh * 60 + em;
}

export function MonitorPage() {
  const [sessions, setSessions] = useState<CachedReservation[]>([]);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Load active sessions from IndexedDB + auto-checkout expired slots
  const loadSessions = useCallback(async () => {
    const today = getPeruDateStr();
    const all = await db.reservations
      .where("reservation_date")
      .equals(today)
      .toArray();
    const nowMinutes = getPeruMinutes();

    // Auto-checkout: sessions past slot_end without checkout
    const expiredNoCheckout = all.filter(
      (r) =>
        r.checked_in_at &&
        !r.checked_out_at &&
        r.status !== "cancelled" &&
        nowMinutes > timeToMinutes(r.slot_end)
    );
    for (const r of expiredNoCheckout) {
      const checkoutTime = `${r.reservation_date}T${r.slot_end}:00-05:00`;
      const updated = { ...r, checked_out_at: checkoutTime };
      await db.reservations.put(updated);
      if (navigator.onLine) {
        lectorFetch("/exit", {
          access_code: r.access_code,
          checkout_time: checkoutTime,
        }).catch(() => {});
      } else {
        await db.pendingExits.add({
          access_code: r.access_code,
          scanned_by: "auto",
          created_at: new Date().toISOString(),
          checkout_time: checkoutTime,
        });
      }
    }

    // Filter: show checked-in, not checked-out, not cancelled
    const active = all.filter((r) => {
      if (!r.checked_in_at || r.status === "cancelled") return false;
      if (r.checked_out_at) return false;
      return true;
    });
    // Sort by checked_in_at descending (most recent first)
    active.sort(
      (a, b) =>
        new Date(b.checked_in_at!).getTime() - new Date(a.checked_in_at!).getTime()
    );
    setSessions(active);
  }, []);

  // Sync from server + reload
  const syncAndReload = useCallback(async () => {
    setSyncing(true);
    try {
      const data = await lectorFetch<{
        reservations: CachedReservation[];
      }>("/sync", {});
      if (data.reservations?.length) {
        await db.reservations.bulkPut(data.reservations);
      }
      setLastSync(new Date());
    } catch {
      // Offline — just use local data
    } finally {
      setSyncing(false);
      await loadSessions();
    }
  }, [loadSessions]);

  // Initial load + auto-refresh every 30s
  useEffect(() => {
    syncAndReload();
    const id = setInterval(syncAndReload, 30000);
    return () => clearInterval(id);
  }, [syncAndReload]);

  // Re-render timers every 10s
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 10000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex min-h-svh flex-col bg-gray-50">
      <OfflineBadge />

      {/* Header */}
      <header className="border-b border-[var(--color-border)] bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            to="/scan"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 transition-all duration-200 active:scale-95"
          >
            <ArrowLeft className="h-5 w-5 text-[var(--color-foreground)]" />
          </Link>
          <h1 className="flex-1 text-base font-bold text-[var(--color-foreground)]">
            Sesiones Activas
          </h1>
          <button
            type="button"
            onClick={syncAndReload}
            disabled={syncing}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 transition-all duration-200 active:scale-95 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 text-[var(--color-foreground)] ${syncing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
        {/* Sync + count info */}
        <div className="mt-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
            <Users className="h-3.5 w-3.5" />
            {sessions.length} sesion{sessions.length !== 1 ? "es" : ""}
          </div>
          {lastSync && (
            <span className="text-xs text-[var(--color-muted-foreground)]">
              Ultima sync:{" "}
              {formatDistanceToNow(lastSync, { addSuffix: false, locale: es })}
            </span>
          )}
        </div>
      </header>

      {/* Session list */}
      <div className="flex-1 p-4">
        {sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
              <ScanLine className="h-8 w-8 text-[var(--color-muted-foreground)]" />
            </div>
            <p className="mt-4 text-sm font-semibold text-[var(--color-foreground)]">
              No hay sesiones activas
            </p>
            <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
              Las sesiones aparecen al registrar entradas
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => (
              <Link
                key={s.id}
                to={`/result/${s.access_code}`}
                className={`block rounded-xl border-l-4 bg-white p-4 shadow-sm transition-all duration-200 active:scale-[0.99] ${sessionColorClass(s.checked_in_at!, s.slot_end)}`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-[var(--color-foreground)]">
                      {s.service_name}
                    </h3>
                    {s.customer_name && (
                      <p className="mt-0.5 text-xs text-[var(--color-muted-foreground)]">
                        {s.customer_name}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Pulsing dot for overtime */}
                    {isOverSlot(s.slot_end) && (
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-danger)] opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--color-danger)]" />
                      </span>
                    )}
                    <span className="rounded-lg bg-gray-100 px-2 py-0.5 text-xs font-semibold text-[var(--color-foreground)]">
                      {s.entries_used}/{s.quantity}
                    </span>
                  </div>
                </div>
                {/* Timer row */}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-[var(--color-muted-foreground)]">
                    {s.slot_start} - {s.slot_end}
                  </span>
                  <SessionTimer
                    checkedInAt={s.checked_in_at!}
                    checkedOutAt={s.checked_out_at}
                    slotEnd={s.slot_end}
                    className="text-xs"
                  />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
