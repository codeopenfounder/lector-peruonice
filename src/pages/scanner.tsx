import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";
import { Activity, Search, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { jwtVerify } from "jose";
import { OfflineBadge } from "@/components/offline-badge";
import { useAuthStore } from "@/stores/auth-store";

const CODE_LENGTH = 6;

/* Corner bracket for viewfinder */
function Corner({ position }: { position: "tl" | "tr" | "bl" | "br" }) {
  const base = "absolute w-6 h-6 border-white/90";
  const styles: Record<string, string> = {
    tl: `${base} top-0 left-0 border-t-[3px] border-l-[3px] rounded-tl-lg`,
    tr: `${base} top-0 right-0 border-t-[3px] border-r-[3px] rounded-tr-lg`,
    bl: `${base} bottom-0 left-0 border-b-[3px] border-l-[3px] rounded-bl-lg`,
    br: `${base} bottom-0 right-0 border-b-[3px] border-r-[3px] rounded-br-lg`,
  };
  return <div className={styles[position]} />;
}

export function ScannerPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const qrRef = useRef<Html5Qrcode | null>(null);
  const [manualCode, setManualCode] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const hasNavigated = useRef(false);

  const goToResult = useCallback(
    async (text: string) => {
      if (hasNavigated.current) return;
      hasNavigated.current = true;

      let code = text.trim().toUpperCase();
      try {
        const secret = new TextEncoder().encode("poi-access-qr-secret-key-2026");
        const { payload } = await jwtVerify(text, secret);
        if (payload.c && typeof payload.c === "string") {
          code = payload.c;
        }
      } catch {
        // Not a JWT — treat as plain access code
      }

      navigate(`/result/${code}`);
    },
    [navigate]
  );

  useEffect(() => {
    hasNavigated.current = false;
    const elementId = "qr-reader";

    const startScanner = async () => {
      try {
        const qr = new Html5Qrcode(elementId);
        qrRef.current = qr;
        await qr.start(
          { facingMode: "environment" },
          { fps: 10 },
          (decodedText) => goToResult(decodedText),
          () => {}
        );
      } catch (err) {
        console.warn("Camera start failed:", err);
        toast.error("No se pudo acceder a la cámara");
      }
    };

    startScanner();

    return () => {
      const scanner = qrRef.current;
      if (!scanner) return;
      try {
        if (scanner.isScanning) {
          scanner.stop().then(() => scanner.clear()).catch(() => {});
        } else {
          scanner.clear();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [goToResult]);

  // Manual input handlers
  const handleManualInput = (index: number, value: string) => {
    const char = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!char) return;
    const updated = [...manualCode];
    updated[index] = char.slice(-1);
    setManualCode(updated);
    if (index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleManualKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      const updated = [...manualCode];
      if (updated[index]) {
        updated[index] = "";
        setManualCode(updated);
      } else if (index > 0) {
        updated[index - 1] = "";
        setManualCode(updated);
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "Enter") {
      handleManualSubmit();
    }
  };

  const handleManualPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, CODE_LENGTH);
    const updated = Array(CODE_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i++) {
      updated[i] = pasted[i];
    }
    setManualCode(updated);
    if (pasted.length === CODE_LENGTH) {
      inputRefs.current[CODE_LENGTH - 1]?.focus();
    } else {
      inputRefs.current[pasted.length]?.focus();
    }
  };

  const handleManualSubmit = () => {
    const code = manualCode.join("");
    if (code.length !== CODE_LENGTH) {
      toast.error("Ingresa el código completo (6 caracteres)");
      return;
    }
    goToResult(code);
  };

  return (
    <div className="flex h-svh flex-col bg-[var(--color-foreground)] overflow-hidden">
      <OfflineBadge />

      {/* ── Header ── */}
      <header className="flex items-center justify-between px-4 py-2.5 bg-[var(--color-foreground)]">
        <div className="flex items-center gap-2">
          <img src="/poi-logo.png" alt="POI" className="h-6 w-auto brightness-0 invert" />
          <span className="text-sm font-bold text-white/70">Lector</span>
        </div>
        <span className="text-xs text-white/50 truncate max-w-[140px]">
          {user?.name ?? ""}
        </span>
        <Link
          to="/monitor"
          className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition-colors active:bg-white/20"
        >
          <Activity className="h-3.5 w-3.5" />
          Monitor
        </Link>
      </header>

      {/* ── Camera viewfinder ── */}
      <div className="relative flex-1 min-h-0 bg-black overflow-hidden">
        <div
          id="qr-reader"
          className="absolute inset-0 overflow-hidden"
        />

        {/* Overlay: dark vignette + viewfinder window */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {/* Dark overlay with transparent center */}
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative z-10 w-56 h-56 sm:w-64 sm:h-64">
            {/* Transparent cutout */}
            <div className="absolute inset-0 rounded-xl" style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)" }} />
            {/* Corner brackets */}
            <Corner position="tl" />
            <Corner position="tr" />
            <Corner position="bl" />
            <Corner position="br" />
            {/* Animated scan line */}
            <div
              className="absolute left-2 right-2 h-[2px] bg-gradient-to-r from-transparent via-[var(--color-primary)] to-transparent opacity-80"
              style={{ animation: "scanline 2.5s ease-in-out infinite" }}
            />
          </div>
        </div>

        {/* Scan instruction badge */}
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 flex justify-center z-20">
          <span className="flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-sm px-3.5 py-1.5 text-[11px] font-medium text-white/90">
            <ScanLine className="h-3.5 w-3.5 text-[var(--color-primary)]" />
            Apunta al código QR
          </span>
        </div>
      </div>

      {/* ── Manual input section ── */}
      <div className="bg-white rounded-t-2xl -mt-3 relative z-10 px-5 pb-6 pt-5 shadow-[0_-4px_20px_rgba(0,0,0,0.15)]">
        <p className="mb-3.5 text-center text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
          Ingreso manual
        </p>

        <div className="flex justify-center gap-2" onPaste={handleManualPaste}>
          {Array.from({ length: CODE_LENGTH }).map((_, i) => (
            <input
              key={i}
              ref={(el) => { inputRefs.current[i] = el; }}
              type="text"
              inputMode="text"
              maxLength={1}
              value={manualCode[i]}
              onChange={(e) => handleManualInput(i, e.target.value)}
              onKeyDown={(e) => handleManualKeyDown(i, e)}
              className="h-12 w-11 rounded-lg border-2 border-[var(--color-border)] bg-[var(--color-muted)] text-center font-mono text-lg font-bold uppercase text-[var(--color-foreground)] transition-all duration-150 focus:border-[var(--color-primary)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/20"
            />
          ))}
        </div>

        <button
          type="button"
          onClick={handleManualSubmit}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-3 text-sm font-semibold text-white transition-all duration-150 active:scale-[0.98] active:brightness-90"
        >
          <Search className="h-4 w-4" />
          Buscar reserva
        </button>
      </div>
    </div>
  );
}
