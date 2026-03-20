import { useAuthStore } from "@/stores/auth-store";

export function isTokenValid(): boolean {
  const token = useAuthStore.getState().token;
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}
