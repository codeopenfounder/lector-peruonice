import { useEffect, useState, useCallback } from "react";
import { WifiOff, CloudUpload, Loader2 } from "lucide-react";
import { getPendingCount, isSyncing, onSyncChange } from "@/lib/sync";

export function OfflineBadge() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setSyncing(isSyncing());
    setPending(await getPendingCount());
  }, []);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);

    // Listen to sync state changes
    const unsub = onSyncChange(refresh);
    refresh();

    // Poll pending count every 5s
    const interval = setInterval(refresh, 5000);

    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
      unsub();
      clearInterval(interval);
    };
  }, [refresh]);

  // Nothing to show — all good
  if (!offline && pending === 0 && !syncing) return null;

  return (
    <div className="fixed top-3 right-3 z-50 flex items-center gap-2 rounded-xl shadow-lg transition-all duration-300">
      {/* Offline badge */}
      {offline && (
        <div className="flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800">
          <WifiOff className="h-3.5 w-3.5" />
          Sin conexión
        </div>
      )}

      {/* Syncing indicator */}
      {syncing && !offline && (
        <div className="flex items-center gap-1.5 rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-semibold text-blue-700">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Sincronizando
        </div>
      )}

      {/* Pending entries badge */}
      {pending > 0 && !syncing && (
        <div className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
          offline
            ? "bg-amber-100 text-amber-800"
            : "bg-orange-100 text-orange-700"
        }`}>
          <CloudUpload className="h-3.5 w-3.5" />
          {pending} pendiente{pending !== 1 ? "s" : ""}
        </div>
      )}
    </div>
  );
}
