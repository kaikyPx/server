import { useEffect, useState } from 'react';
import { remainingSeconds } from '@/features/duel/utils/jankenCountdown';

/** Segundos restantes até `deadlineAt` (relógio do servidor), ou null sem prazo. */
export function useDuelPresenceCountdown(
  deadlineAt: number | null | undefined,
  clockOffset: number,
): number | null {
  const compute = () =>
    remainingSeconds(deadlineAt, clockOffset, Date.now());
  const [seconds, setSeconds] = useState<number | null>(compute);

  useEffect(() => {
    setSeconds(compute());
    if (!deadlineAt) return undefined;
    const timer = window.setInterval(() => setSeconds(compute()), 500);
    return () => window.clearInterval(timer);
    // compute depende só destes dois valores.
  }, [deadlineAt, clockOffset]);

  return seconds;
}
