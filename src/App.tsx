import { useEffect, useRef } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import { LoginPage } from "@/pages/login";
import { ScannerPage } from "@/pages/scanner";
import { ResultPage } from "@/pages/result";
import { MonitorPage } from "@/pages/monitor";
import { runFullSync, syncPendingEntries, syncPendingExits, cleanupOldData } from "@/lib/sync";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function SyncManager() {
  const token = useAuthStore((s) => s.token);
  const didInit = useRef(false);

  useEffect(() => {
    if (!token) return;

    // One-time init: cleanup old data
    if (!didInit.current) {
      didInit.current = true;
      cleanupOldData();
    }

    // Sync pending entries when coming back online
    const handleOnline = () => {
      syncPendingEntries();
      syncPendingExits();
    };
    window.addEventListener("online", handleOnline);

    // Periodic sync: every 30s, push pending entries if any
    const interval = setInterval(() => {
      if (navigator.onLine) { syncPendingEntries(); syncPendingExits(); }
    }, 30000);

    // Full sync every 2 minutes
    const fullInterval = setInterval(() => {
      if (navigator.onLine) runFullSync();
    }, 120000);

    return () => {
      window.removeEventListener("online", handleOnline);
      clearInterval(interval);
      clearInterval(fullInterval);
    };
  }, [token]);

  return null;
}

export default function App() {
  return (
    <>
      <SyncManager />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/scan" element={<ProtectedRoute><ScannerPage /></ProtectedRoute>} />
        <Route path="/result/:code" element={<ProtectedRoute><ResultPage /></ProtectedRoute>} />
        <Route path="/monitor" element={<ProtectedRoute><MonitorPage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/scan" replace />} />
      </Routes>
    </>
  );
}
