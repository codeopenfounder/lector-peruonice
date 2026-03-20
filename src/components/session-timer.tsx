import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";

interface SessionTimerProps {
  checkedInAt: string;
  slotEnd?: string;
  className?: string;
}

function parseSlotEnd(slotEnd: string): Date {
  const [h, m] = slotEnd.split(":").map(Number);
  const now = new Date();
  now.setHours(h, m, 0, 0);
  return now;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, "0")}min`;
  }
  return `${minutes}min ${seconds.toString().padStart(2, "0")}s`;
}

export function SessionTimer({ checkedInAt, slotEnd, className = "" }: SessionTimerProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = new Date(checkedInAt).getTime();
    const tick = () => setElapsed(Date.now() - start);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [checkedInAt]);

  const isOvertime = slotEnd ? Date.now() > parseSlotEnd(slotEnd).getTime() : false;

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono text-sm tabular-nums ${
        isOvertime ? "font-bold text-[var(--color-danger)]" : ""
      } ${className}`}
    >
      {isOvertime && <AlertTriangle className="h-3.5 w-3.5" />}
      {formatElapsed(elapsed)}
    </span>
  );
}
