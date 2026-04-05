import { useEffect, useState, useCallback, useMemo } from "react";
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
  MapPin,
  LogOut,
  Loader2,
  AlertCircle,
  TimerOff,
  Timer,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { lectorFetch } from "@/lib/api";
import { db, type CachedReservation } from "@/lib/db";
import { useAuthStore } from "@/stores/auth-store";
import {
  getPeruDateStr,
  getPeruMinutes,
  timeToMinutes,
  to12h,
  formatMinutesCountdown,
} from "@/lib/peru-time";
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

function sessionProgressPercent(checkedInAt: string, slotStart: string, slotEnd: string, checkedOutAt?: string | null): number {
  const duration = slotDurationMinutes(slotStart, slotEnd);
  if (duration <= 0) return 0;
  const now = checkedOutAt ? new Date(checkedOutAt).getTime() : Date.now();
  const elapsed = (now - new Date(checkedInAt).getTime()) / 60000;
  return Math.min(100, Math.round((elapsed / duration) * 100));
}

type AccessStatus =
  | { type: "allowed" }
  | { type: "too_early"; minutesUntil: number }
  | { type: "expired" }
  | { type: "wrong_date"; reservationDate: string };

const EARLY_ACCESS_MINUTES = 45;

function getAccessStatus(reservation: CachedReservation): AccessStatus {
  const todayPeru = getPeruDateStr();
  const nowMinutes = getPeruMinutes();

  if (reservation.reservation_date !== todayPeru) {
    return { type: "wrong_date", reservationDate: reservation.reservation_date };
  }

  const slotStartMin = timeToMinutes(reservation.slot_start);
  const slotEndMin = timeToMinutes(reservation.slot_end);
  const earlyAccessMin = slotStartMin - EARLY_ACCESS_MINUTES;

  if (nowMinutes > slotEndMin) {
    return { type: "expired" };
  }

  if (nowMinutes < earlyAccessMin) {
    return { type: "too_early", minutesUntil: earlyAccessMin - nowMinutes };
  }

  return { type: "allowed" };
}

function formatDateES(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${parseInt(d)} ${months[parseInt(m) - 1]} ${y}`;
}

export function ResultPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [reservation, setReservation] = useState<CachedReservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showEntry, setShowEntry] = useState(false);
  const [entryCount, setEntryCount] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const [showExit, setShowExit] = useState(false);
  const [submittingExit, setSubmittingExit] = useState(false);

  // Tick every second for countdown/session updates
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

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
          checked_out_at: string | null;
          customer_name: string | null;
        }>("/lookup", { access_code: code.toUpperCase() });

        if (!cancelled && data.success) {
          const mapped: CachedReservation = {
            id: data.id,
            access_code: data.access_code,
            service_name: data.service_name,
            reservation_date: data.reservation_date,
            slot_start: data.slot_start.slice(0, 5),
            slot_end: data.slot_end.slice(0, 5),
            quantity: data.quantity,
            entries_used: data.entries_used,
            status: data.status,
            checked_in_at: data.checked_in_at,
            checked_out_at: data.checked_out_at ?? null,
            customer_name: data.customer_name,
            branch_name: data.branch_name ?? null,
          };
          setReservation(mapped);
          await db.reservations.put(mapped);
        } else if (!cancelled) {
          setError("Reserva no encontrada");
        }
      } catch {
        const cached = await db.reservations
          .where("access_code")
          .equals(code.toUpperCase())
          .first();
        if (!cancelled) {
          if (cached) setReservation(cached);
          else setError("Reserva no encontrada");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [code]);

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
        await db.pendingEntries.add({
          access_code: code.toUpperCase(),
          entries_count: entryCount,
          scanned_by: user?.id ?? null,
          created_at: new Date().toISOString(),
        });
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
        toast.success("Guardado offline - se sincronizará automáticamente");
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

  const handleConfirmExit = useCallback(async () => {
    if (!reservation || !code) return;
    setSubmittingExit(true);

    try {
      if (navigator.onLine) {
        const data = await lectorFetch<{
          success: boolean;
          checked_out_at: string;
        }>("/exit", {
          access_code: code.toUpperCase(),
        });
        if (data.success) {
          const updated: CachedReservation = {
            ...reservation,
            checked_out_at: data.checked_out_at,
          };
          setReservation(updated);
          await db.reservations.put(updated);
        }
      } else {
        await db.pendingExits.add({
          access_code: code.toUpperCase(),
          scanned_by: user?.id ?? null,
          created_at: new Date().toISOString(),
        });
        const updated: CachedReservation = {
          ...reservation,
          checked_out_at: new Date().toISOString(),
        };
        setReservation(updated);
        await db.reservations.put(updated);
        toast.success("Guardado offline - se sincronizará automáticamente");
      }

      toast.success("Salida registrada");
      setShowExit(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al registrar salida");
    } finally {
      setSubmittingExit(false);
    }
  }, [reservation, code, user?.id]);

  const remaining = reservation ? reservation.quantity - reservation.entries_used : 0;
  const ratio = reservation ? reservation.entries_used / reservation.quantity : 0;
  const statusKey = (reservation?.status ?? "confirmed") as StatusKey;

  // Time-based access validation (recalculated every tick)
  const accessStatus = useMemo<AccessStatus | null>(() => {
    if (!reservation) return null;
    return getAccessStatus(reservation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservation, Math.floor(Date.now() / 1000)]);

  const canRegister =
    statusKey !== "cancelled" &&
    statusKey !== "completed" &&
    remaining > 0 &&
    accessStatus?.type === "allowed";

  // --- Loading ---
  if (loading) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-white px-6">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--color-primary)]" />
        <p className="mt-3 text-sm text-[var(--color-muted-foreground)]">Buscando reserva...</p>
      </div>
    );
  }

  // --- Error ---
  if (error || !reservation) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-white px-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
          <AlertCircle className="h-8 w-8 text-[var(--color-danger)]" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-[var(--color-foreground)]">
          {error ?? "Reserva no encontrada"}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">Código: {code?.toUpperCase()}</p>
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
          <h1 className="text-base font-bold text-[var(--color-foreground)]">Detalle de Reserva</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_COLORS[statusKey] ?? STATUS_COLORS.confirmed}`}>
          {STATUS_LABELS[statusKey] ?? statusKey}
        </span>
      </header>

      <div className="flex-1 space-y-4 p-4">
        {/* Main card */}
        <div className="rounded-xl bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50">
                <ScanLine className="h-5 w-5 text-[var(--color-primary)]" />
              </div>
              <h2 className="text-base font-bold text-[var(--color-foreground)]">
                {reservation.service_name}
              </h2>
            </div>
            <span className="rounded-lg bg-gray-100 px-2.5 py-1 font-mono text-xs font-bold text-[var(--color-muted-foreground)]">
              {reservation.access_code}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-3 text-sm">
              <Calendar className="h-4 w-4 shrink-0 text-[var(--color-muted-foreground)]" />
              <span className="shrink-0 text-[var(--color-muted-foreground)]">Fecha</span>
              <span className="ml-auto text-right font-medium text-[var(--color-foreground)]">
                {formatDateES(reservation.reservation_date)}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Clock className="h-4 w-4 shrink-0 text-[var(--color-muted-foreground)]" />
              <span className="shrink-0 text-[var(--color-muted-foreground)]">Horario</span>
              <span className="ml-auto text-right font-medium text-[var(--color-foreground)]">
                {to12h(reservation.slot_start)} — {to12h(reservation.slot_end)}
              </span>
            </div>
            {reservation.branch_name && (
              <div className="flex items-center gap-3 text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-[var(--color-muted-foreground)]" />
                <span className="shrink-0 text-[var(--color-muted-foreground)]">Sede</span>
                <span className="ml-auto min-w-0 text-right font-medium text-[var(--color-foreground)]">
                  {reservation.branch_name}
                </span>
              </div>
            )}
            {reservation.customer_name && (
              <div className="flex items-center gap-3 text-sm">
                <User className="h-4 w-4 shrink-0 text-[var(--color-muted-foreground)]" />
                <span className="shrink-0 text-[var(--color-muted-foreground)]">Cliente</span>
                <span className="ml-auto min-w-0 text-right font-medium text-[var(--color-foreground)]">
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
              <span className="font-bold text-[var(--color-foreground)]">{reservation.entries_used}</span> de {reservation.quantity}
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${progressColor(ratio)}`}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>

          {reservation.checked_in_at && (
            <div className="mt-4 rounded-lg bg-gray-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--color-muted-foreground)]">
                  {reservation.checked_out_at ? "Sesión finalizada" : "En sesión"}
                </span>
                <SessionTimer
                  checkedInAt={reservation.checked_in_at}
                  checkedOutAt={reservation.checked_out_at}
                  slotEnd={reservation.slot_end}
                />
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, sessionProgressPercent(
                      reservation.checked_in_at,
                      reservation.slot_start,
                      reservation.slot_end,
                      reservation.checked_out_at,
                    ))}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-[var(--color-muted-foreground)]">
                <span>{to12h(reservation.slot_start)}</span>
                <span>{to12h(reservation.slot_end)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Access status messages */}
        {accessStatus?.type === "wrong_date" && statusKey !== "cancelled" && statusKey !== "completed" && (
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 p-4">
            <ShieldAlert className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">Reserva para otro día</p>
              <p className="mt-0.5 text-xs text-amber-600">
                Esta reserva es para el {formatDateES(accessStatus.reservationDate)}. El acceso solo se habilita el día de la reserva.
              </p>
            </div>
          </div>
        )}

        {accessStatus?.type === "too_early" && statusKey !== "cancelled" && statusKey !== "completed" && (
          <div className="flex items-start gap-3 rounded-xl bg-blue-50 border border-blue-200 p-4">
            <Timer className="h-5 w-5 text-blue-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-blue-800">Acceso anticipado no disponible</p>
              <p className="mt-0.5 text-xs text-blue-600">
                El acceso se habilita 45 minutos antes del turno.
                Disponible en <span className="font-bold">{formatMinutesCountdown(accessStatus.minutesUntil)}</span>.
              </p>
            </div>
          </div>
        )}

        {accessStatus?.type === "expired" && statusKey !== "cancelled" && statusKey !== "completed" && (
          <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 p-4">
            <TimerOff className="h-5 w-5 text-red-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-800">Turno finalizado</p>
              <p className="mt-0.5 text-xs text-red-600">
                El horario {to12h(reservation.slot_start)} — {to12h(reservation.slot_end)} ya finalizó. No se puede registrar acceso.
              </p>
            </div>
          </div>
        )}

        {/* Action section */}
        {canRegister && (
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
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmEntry}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-success)] px-4 py-3.5 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => { setShowEntry(false); setEntryCount(1); }}
                  className="w-full text-center text-sm text-[var(--color-muted-foreground)]"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        )}

        {/* Exit action */}
        {reservation.checked_in_at && !reservation.checked_out_at && statusKey !== "cancelled" && (
          <div className="rounded-xl bg-white p-5 shadow-sm">
            {!showExit ? (
              <button
                type="button"
                onClick={() => setShowExit(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gray-800 px-4 py-3.5 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4" />
                Registrar Salida
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-center text-sm text-[var(--color-muted-foreground)]">
                  Confirmar salida del cliente?
                </p>
                <button
                  type="button"
                  disabled={submittingExit}
                  onClick={handleConfirmExit}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gray-800 px-4 py-3.5 text-sm font-semibold text-white transition-all duration-200 active:scale-[0.98] disabled:opacity-60"
                >
                  {submittingExit ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Confirmar Salida
                </button>
                <button
                  type="button"
                  onClick={() => setShowExit(false)}
                  className="w-full text-center text-sm text-[var(--color-muted-foreground)]"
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
