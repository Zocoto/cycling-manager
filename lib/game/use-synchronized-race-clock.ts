"use client";

import { useEffect, useState } from "react";

/**
 * Fait avancer l'heure reçue du serveur avec une durée locale monotone. Une
 * horloge système mal réglée chez un spectateur ne peut ainsi plus le placer
 * sur un autre tronçon du direct.
 */
export function useSynchronizedRaceClock(
  serverNowIso: string,
  refreshIntervalMs: number | null,
  roadFinishAt?: string | null,
) {
  const [clock, setClock] = useState(() => new Date(serverNowIso));

  useEffect(() => {
    if (refreshIntervalMs === null) return;
    const serverStartedAt = Date.parse(serverNowIso);
    const monotonicStartedAt = window.performance.now();
    const finish = roadFinishAt ? Date.parse(roadFinishAt) : NaN;
    let timer: number;
    const tick = () => {
      const current = serverStartedAt + (window.performance.now() - monotonicStartedAt);
      setClock(new Date(current));
      // The usual 250 ms live tick skips riders spaced 160 ms apart.
      // Only sample faster during the close-up, without resetting the clock.
      const closeUp = current >= finish - 2_500 && current <= finish + 12_000;
      timer = window.setTimeout(tick, closeUp ? 1_000 / 30 : refreshIntervalMs);
    };

    tick();
    return () => window.clearTimeout(timer);
  }, [refreshIntervalMs, serverNowIso, roadFinishAt]);

  return clock;
}
