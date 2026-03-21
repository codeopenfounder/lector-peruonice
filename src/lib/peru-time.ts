// Peru timezone helpers (UTC-5, no DST)

export function getNowPeru(): Date {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utcMs - 5 * 3600000);
}

export function getPeruDateStr(): string {
  const p = getNowPeru();
  const y = p.getFullYear();
  const m = String(p.getMonth() + 1).padStart(2, "0");
  const d = String(p.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getPeruMinutes(): number {
  const p = getNowPeru();
  return p.getHours() * 60 + p.getMinutes();
}

export function timeToMinutes(t: string): number {
  const parts = t.split(":").map(Number);
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
}

export function to12h(time24: string): string {
  const [h, m] = time24.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatMinutesCountdown(mins: number): string {
  if (mins < 1) return "menos de 1 min";
  if (mins < 60) return `${Math.ceil(mins)} min`;
  const h = Math.floor(mins / 60);
  const m = Math.ceil(mins % 60);
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}
