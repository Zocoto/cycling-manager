"use client";

import { useEffect, useRef } from "react";

export function panRaceViewport(region: HTMLElement, target: number, animate: boolean) {
  // Use native RTL offsets, including negative values. Initial framing must
  // also work in browsers that reject the "instant" scroll behavior.
  if (animate) {
    try {
      if (
        typeof region.scrollTo === "function" &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === false
      ) {
        region.scrollTo({ left: target, behavior: "smooth" });
        return;
      }
    } catch {
      // Some WebViews expose these APIs but reject the options object.
    }
  }
  region.scrollLeft = target;
}

// The road is wider than a phone. Frame the riders once per phase, leaving
// manual panning alone until the next milestone. No per-frame layout reads.
export function useRaceCamera(focusPercent?: number, fixedShot = false) {
  const viewport = useRef<HTMLDivElement>(null);
  const previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    const region = viewport.current;
    if (!region || focusPercent === undefined || region.scrollWidth <= region.clientWidth) return;
    const target = region.scrollWidth * (focusPercent / 100 - 1) + region.clientWidth / 2;
    panRaceViewport(region, target, !fixedShot && previous.current !== undefined);
    previous.current = focusPercent;
  }, [focusPercent, fixedShot]);
  return viewport;
}
