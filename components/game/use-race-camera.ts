"use client";

import { useEffect, useRef } from "react";

// The road is wider than a phone. Frame the riders once per phase, leaving
// manual panning alone until the next milestone. No per-frame layout reads.
export function useRaceCamera(focusPercent?: number) {
  const viewport = useRef<HTMLDivElement>(null);
  const previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    const region = viewport.current;
    if (!region || focusPercent === undefined || region.scrollWidth <= region.clientWidth) return;
    const target = region.scrollWidth * (focusPercent / 100 - 1) + region.clientWidth / 2;
    region.scrollTo({
      left: target,
      behavior: previous.current === undefined || window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant" : "smooth",
    });
    previous.current = focusPercent;
  }, [focusPercent]);
  return viewport;
}
