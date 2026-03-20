import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Minus,
  Plus,
  Check,
  ScanLine,
  User,
  Calendar,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { lectorFetch } from "@/lib/api";
import { db, type CachedReservation } from "@/lib/db";
import { useAuthStore } from "@/stores/auth-store";
import { SessionTimer } from "@/components/session-timer";
import { OfflineBadge } from "@/components/offline-badge";

type StatusKey = "confirmed" | "partial" | "completed" | "cancelled";

const STATUS_LABELS: Record<StatusKey, string> = {
  confirmed: "Confirmada",
  partial: "Parcial",
  completed: "Completada",
  cancelled: "Cancelada",
};

const STATUS_COLORS: Record<StatusKey, string> = {
  confirmed: "bg-green-100 text-green-700",
  partial: "bg-amber-100 text-amber-700",
  completed: "bg-blue-100 text-blue-700",
  cancelled: "bg-red-100 text-red-700",
};

function progressColor(ratio: number): string {
  if (ratio < 0.5) return "bg-[var(--color-success)]";
  if (ratio < 0.8) return "bg-[var(--color-warning)]";
  return "bg-[var(--color-danger)]";
}

function slotDurationMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return (eh * 60 + em) - (sh * 60 + sm);
}

function sessionProgressPercent(checkedInAt: string, slotStart: string, slotEnd: string): number {
  const duration = slotDurationMinutes(slotStart, slotEnd);
  if (duration <= 0) return 0;
  const elapsed = (Date.now() - new Date(checkedInAt).getTime()) / 60000;
  return Math.min(100, Math.round((elapsed / duration) * 100));
}

export function ResultPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [reservation, setReservation] = useState<CachedReservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Entry registration state
  const [showEntry, setShowEntry] = useState(false);
  const [entryCount, setEntryCount] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  // Session progress ticker
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!reservation?.checked_in_at) return;
    const id = setInterval(() => setTick((t) => t + 1), 10000);
    return () => clearInterval(id);
  }, [reservation?.checked_in_at]);

  // Fetch reservation
  useEffect(() => {
    if (!code) return;
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        const data = await lectorFetch<{
          success: boolean;
          id: string;
          access_code: string;
          service_name: string;
          branch_name: string;
          reservation_date: string;
          slot_start: string;
          slot_end: string;
          quantity: number;
          entries_used: number;
          remaining: number;
          status: string;
          checked_in_at: string | null;
          customer_name: string | null;
        }>("/lookup", {
          access_code: code.toUpperCase(),
        });
        if (!cancelled && data.success) {
          const mapped: CachedReservation = {
            id: data.id,
            access_code: data.access_code,
            service_name: data.service_name,
            reservation_date: data.reservation_date,
            slot_start: data.slot_start,
            slot_end: data.slot_end,
            quantity: data.quantity,
            entries_used: data.entries_used,
            status: data.status,
            checked_in_at: data.checked_in_at,
            customer_name: data.customer_name,
          };
          setReservation(mapped);
          await db.reservations.put(mapped);
        } else if (!cancelled) {
          setError("Reserva no encontrada");
        }
      } catch {
        // Offline fallback
        const cached = await db.reservations
          .where("access_code")
          .equals(code.toUpperCase())
          .first();
        if (!cancelled) {
          if (cached) {
            setReservation(cached);
          } else {
            setError("Reserva no encontrada");
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [code]);

  // Submit entry
  const handleConfirmEntry = useCallback(async () => {
    if (!reservation || !code) return;
    setSubmitting(true);

    try {
      if (navigator.onLine) {
        const data = await lectorFetch<{
          success: boolean;
          entries_registered: number;
          entries_used: number;
          remaining: number;
          is_complete: boolean;
          checked_in_at: string;
          total_entries: number;
          service_name: string;
        }>("/entry", {
          access_code: code.toUpperCase(),
          entries_count: entryCount,
        });
        if (data.success) {
          const updated: CachedReservation = {
            ...reservation,
            entries_used: data.entries_used,
            status: data.is_complete ? "completed" : reservation.status,
            checked_in_at: data.checked_in_at ?? reservation.checked_in_at,
          };
          setReservation(updated);
          await db.reservations.put(updated);
        }
      } else {
        // Offline: save pending entry
        await db.pendingEntries.add({
          access_code: code.toUpperCase(),
          entries_count: entryCount,
          scanned_by: user?.id ?? null,
          created_at: new Date().toISOString(),
        });
        // Optimistic local update
        const updated = {
          ...reservation,
          entries_used: reservation.entries_used + entryCount,
          status:
            reservation.entries_used + entryCount >= reservation.quantity
              ? "completed"
              : "partial",
          checked_in_at: reservation.checked_in_at ?? new Date().toISOString(),
        };
        setReservation(updated);
        await db.reservations.put(updated);
        toast.success("Guardado offline - se sincronizara automaticamente");
      }

      toast.success(
        `Entrada registrada: ${entryCount} de ${reservation.quantity - reservation.entries_used} restantes`
      );
      setShowEntry(false);
      setEntryCount(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al registrar entrada");
    } finally {
      setSubmitting(false);
    }
  }, [reservation, code, entryCount, user?.id]);

  const remaining = reservation ? reservation.quantity - reservation.entries_used : 0;
  const ratio = reservation ? reservation.entries_used / reservation.quantity : 0;
  const statusKey = (reservation?.status ?? "confirmed") as StatusKey;

  // --- Loading skeleton ---
  if (loading) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-white px-6">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
        <p className="mt-3 text-sm text-[var(--color-muted-foreground)]">
          Buscando reserva...
        </p>
      </div>
    );
  }

  // --- Error state ---
  if (error || !reservation) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-white px-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
          <AlertCircle className="h-8 w-8 text-[var(--color-danger)]" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-[var(--color-foreground)]">
          {error ?? "Reserva no encontrada"}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
          Codigo: {code?.toUpperCase()}
        </p>
        <button
          type="button"
          onClick={() => navigate("/scan", { replace: true })}
          className="mt-6 flex items-center gap-2 rounded-xl bg-[var(--color-primary)] px-6 py-3 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a escanear
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col bg-gray-50">
      <OfflineBadge />

      {/* Header */}
      <header className="flex items-center gap-3 border-b border-[var(--color-border)] bg-white px-4 py-3">
        <button
          type="button"
          onClick={() => navigate("/scan", { replace: true })}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 transition-all duration-200 active:scale-95"
        >
          <ArrowLeft className="h-5 w-5 text-[var(--color-foreground)]" />
        </button>
        <div className="flex-1">
          <h1 className="text-base font-bold text-[var(--color-foreground)]">
            Detalle de Reserva
          </h1>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_COLORS[statusKey] ?? STATUS_COLORS.confirmed}`}
        >
          {STATUS_LABELS[statusKey] ?? statusKey}
        </span>
      </header>

      <div className="flex-1 space-y-4 p-4">
        {/* Main card */}
        <div className="rounded-xl bg-white p-5 shadow-sm">
          {/* Service + code */}
          <div className="mb-4 flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50">
                <ScanLine className="h-5 w-5 text-[var(--color-primary)]" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--color-foreground)]">
                  {reservation.service_name}
                </h2>
              </div>
            </div>
            <span className="rounded-lg bg-gray-100 px-2.5 py-1 font-mono text-xs font-bold text-[var(--color-muted-foreground)]">
              {reservation.access_code}
            </span>
          </div>

          {/* Info rows */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 text-sm">
              <Calendar className="h-4 w-4 text-[var(--color-muted-foreground)]" />
              <span className="text-[var(--color-muted-foreground)]">Fecha</span>
              <span className="ml-auto font-medium text-[var(--color-foreground)]">
                {reservation.reservation_date}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Clock className="h-4 w-4 text-[var(--color-muted-foreground)]" />
              <span className="text-[var(--color-muted-foreground)]">Horario</span>
              <span className="ml-auto font-medium text-[var(--color-foreground)]">
                {reservation.slot_start} - {reservation.slot_end}
              </span>
            </div>
            {reservation.customer_name && (
              <div className="flex items-center gap-3 text-sm">
                <User className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                <span className="text-[var(--color-muted-foreground)]">Cliente</span>
                <span className="ml-auto font-medium text-[var(--color-foreground)]">
                  {reservation.customer_name}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Progress card */}
        <div className="rounded-xl bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-sm font-semibold text-[var(--color-foreground)]">Entradas</span>
            <span className="text-sm text-[var(--color-muted-foreground)]">
              <span className="font-bold text-[var(--color-foreground)]">
                {reservation.entries_used}
              </span>{" "}
              de {reservation.quantity}
            </span>
          </div>
          {/* Progress bar */}
          <div className="h-3 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${progressColor(ratio)}`}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>

          {/* Session timer */}
          {reservation.checked_in_at && (
            <div className="mt-4 rounded-lg bg-gray-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted-foreground)]">
                  En sesion
                </span>
                <SessionTimer
                  checkedInAt={reservation.checked_in_at}
                  slotEnd={reservation.slot_end}
                />
              </div>
              {/* Duration bar */}
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      sessionProgressPercent(
                        reservation.checked_in_at,
                        reservation.slot_start,
                        reservation.slot_end
                      )
                    )}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-[var(--color-muted-foreground)]">
                <span>{reservation.slot_start}</span>
                <span>{reservation.slot_end}</span>
              </div>
            </div>
          )}
        </div>

        {/* Action section */}
        {statusKey !== "cancelled" && statusKey !== "completed" && remaining > 0 && (
          <div className="rounded-xl bg-white p-5 shadow-sm">
            {!showEntry ? (
              <button
                type="button"
                onClick={() => setShowEntry(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-3.5 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98]"
              >
                <Check className="h-4 w-4" />
                Registrar Entrada
              </button>
            ) : (
              <div className="space-y-4">
                <p className="text-center text-sm font-medium text-[var(--color-foreground)]">
                  Cantidad a registrar
                </p>
                {/* Quantity selector */}
                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    disabled={entryCount <= 1}
                    onClick={() => setEntryCount((c) => Math.max(1, c - 1))}
                    className="flex h-12 w-12 items-center justify-center rounded-xl bg-gray-100 text-[var(--color-foreground)] transition-all duration-200 active:scale-95 disabled:opacity-30"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <span className="w-12 text-center text-3xl font-bold text-[var(--color-foreground)]">
                    {entryCount}
                  </span>
                  <button
                    type="button"
                    disabled={entryCount >= remaining}
                    onClick={() => setEntryCount((c) => Math.min(remaining, c + 1))}
                    className="flex h-12 w-12 items-center justify-center rounded-xl bg-gray-100 text-[var(--color-foreground)] transition-all duration-200 active:scale-95 disabled:opacity-30"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
                {/* Confirm */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmEntry}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-success)] px-4 py-3.5 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEntry(false);
                    setEntryCount(1);
                  }}
                  className="w-full text-center text-sm text-[var(--color-muted-foreground)] transition-all duration-200"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom back link */}
      <div className="border-t border-[var(--color-border)] bg-white px-4 py-4">
        <button
          type="button"
          onClick={() => navigate("/scan", { replace: true })}
          className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[var(--color-border)] bg-white px-4 py-3 text-sm font-semibold text-[var(--color-foreground)] transition-all duration-200 active:scale-[0.98]"
        >
          <ScanLine className="h-4 w-4" />
          Volver a escanear
        </button>
      </div>
    </div>
  );
}
