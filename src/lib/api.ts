import { useAuthStore } from "@/stores/auth-store";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "https://erp.peruonice.com";

export async function lectorFetch<T = unknown>(
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${API_BASE}/api/lector${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({ error: "Error de red" }));
  if (!res.ok) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  // API wraps responses in { success, data } or { success, reservations } etc.
  // Return the inner data if present, otherwise the full response
  if (json.data !== undefined) return json.data as T;
  return json as T;
}
