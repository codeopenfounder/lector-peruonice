import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Delete } from "lucide-react";
import { toast } from "sonner";
import { lectorFetch } from "@/lib/api";
import { db } from "@/lib/db";
import { useAuthStore } from "@/stores/auth-store";

const PIN_LENGTH = 4;

export function LoginPage() {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const errorTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => {
      if (errorTimeout.current) clearTimeout(errorTimeout.current);
    };
  }, []);

  const handleSubmit = useCallback(
    async (fullPin: string) => {
      setLoading(true);
      setError(false);

      try {
        const data = await lectorFetch<{
          token: string;
          user: {
            id: string;
            name: string;
            tenant_id: string;
            branch_id: string;
            branch_name: string;
          };
        }>("/auth", { pin: fullPin });

        setAuth(data.token, {
          id: data.user.id,
          name: data.user.name,
          tenantId: data.user.tenant_id,
          branchId: data.user.branch_id ?? "",
          branchName: data.user.branch_name ?? "",
        });

        try {
          const sync = await lectorFetch<{
            reservations: Array<{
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
              customer_name: string | null;
            }>;
          }>("/sync", {});
          if (sync.reservations?.length) {
            await db.reservations.bulkPut(sync.reservations);
          }
        } catch {
          // Sync failure is non-blocking
        }

        toast.success(`Bienvenido, ${data.user.name}`);
        navigate("/scan", { replace: true });
      } catch (err) {
        setError(true);
        setPin("");
        toast.error(err instanceof Error ? err.message : "PIN incorrecto");
        errorTimeout.current = setTimeout(() => setError(false), 600);
      } finally {
        setLoading(false);
      }
    },
    [navigate, setAuth]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (loading) return;
      setError(false);
      setPin((prev) => {
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          setTimeout(() => handleSubmit(next), 50);
        }
        return next.length <= PIN_LENGTH ? next : prev;
      });
    },
    [loading, handleSubmit]
  );

  const handleDelete = useCallback(() => {
    if (loading) return;
    setPin((prev) => prev.slice(0, -1));
  }, [loading]);

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-white px-6 py-10">
      {/* Brand with logo */}
      <div className="mb-10 text-center" style={{ animation: "fadeInUp 0.5s ease-out" }}>
        <img
          src="/poi-logo.png"
          alt="Peru On Ice"
          className="mx-auto mb-3 h-14 w-auto"
        />
        <h1 className="text-2xl font-bold tracking-tight text-[var(--color-foreground)]">
          POI <span className="text-[var(--color-primary)]">Lector</span>
        </h1>
        <span className="mt-2 inline-block rounded-full bg-gray-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
          Control de Acceso
        </span>
      </div>

      {/* PIN Dots */}
      <div
        className={`mb-8 flex gap-4 ${error ? "animate-shake" : ""}`}
        style={{ animation: "fadeInUp 0.5s ease-out 0.1s both" }}
      >
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <div
            key={i}
            className={`flex h-14 w-14 items-center justify-center rounded-xl border-2 text-2xl font-bold font-mono transition-all duration-200 ${
              i < pin.length
                ? "border-[var(--color-primary)] bg-red-50 text-[var(--color-primary)]"
                : "border-[var(--color-border)] bg-white text-transparent"
            } ${error ? "border-[var(--color-danger)] bg-red-50" : ""}`}
          >
            {i < pin.length ? "\u2022" : ""}
          </div>
        ))}
      </div>

      {/* Loading indicator */}
      {loading && (
        <div className="mb-6 flex items-center gap-2 text-sm text-[var(--color-muted-foreground)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--color-primary)]" />
          Verificando...
        </div>
      )}

      {/* Numpad */}
      <div
        className="grid w-full max-w-[280px] grid-cols-3 gap-3"
        style={{ animation: "fadeInUp 0.5s ease-out 0.2s both" }}
      >
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button
            key={n}
            type="button"
            disabled={loading}
            onClick={() => handleDigit(String(n))}
            className="flex h-16 items-center justify-center rounded-2xl bg-gray-50 text-xl font-semibold text-[var(--color-foreground)] transition-all duration-150 active:scale-95 active:bg-gray-100 disabled:opacity-50"
          >
            {n}
          </button>
        ))}
        <div />
        <button
          type="button"
          disabled={loading}
          onClick={() => handleDigit("0")}
          className="flex h-16 items-center justify-center rounded-2xl bg-gray-50 text-xl font-semibold text-[var(--color-foreground)] transition-all duration-150 active:scale-95 active:bg-gray-100 disabled:opacity-50"
        >
          0
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={handleDelete}
          className="flex h-16 items-center justify-center rounded-2xl bg-gray-50 text-[var(--color-muted-foreground)] transition-all duration-150 active:scale-95 active:bg-gray-100 disabled:opacity-50"
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>

      {/* Footer */}
      <p
        className="mt-10 text-xs text-[var(--color-muted-foreground)]"
        style={{ animation: "fadeInUp 0.5s ease-out 0.3s both" }}
      >
        Peru On Ice &mdash; Sistema de Control
      </p>
    </div>
  );
}
