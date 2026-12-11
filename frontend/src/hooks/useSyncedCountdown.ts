import { useEffect, useState } from "react";

export function useSyncedCountdown(endsAt: number | null, clockOffsetMs: number): number {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    endsAt === null ? 0 : Math.max(0, endsAt - (Date.now() + clockOffsetMs)),
  );

  useEffect(() => {
    if (endsAt === null) {
      setRemainingMs(0);
      return;
    }

    const computeRemaining = () => Math.max(0, endsAt - (Date.now() + clockOffsetMs));
    setRemainingMs(computeRemaining());

    const intervalId = window.setInterval(() => {
      const next = computeRemaining();
      setRemainingMs(next);
      if (next <= 0) {
        window.clearInterval(intervalId);
      }
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [endsAt, clockOffsetMs]);

  return remainingMs;
}
