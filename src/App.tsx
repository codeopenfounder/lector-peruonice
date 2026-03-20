import { Routes, Route, Navigate } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import { LoginPage } from "@/pages/login";
import { ScannerPage } from "@/pages/scanner";
import { ResultPage } from "@/pages/result";
import { MonitorPage } from "@/pages/monitor";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/scan" element={<ProtectedRoute><ScannerPage /></ProtectedRoute>} />
      <Route path="/result/:code" element={<ProtectedRoute><ResultPage /></ProtectedRoute>} />
      <Route path="/monitor" element={<ProtectedRoute><MonitorPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/scan" replace />} />
    </Routes>
  );
}
