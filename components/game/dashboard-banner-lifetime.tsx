"use client";

import { useCallback, useSyncExternalStore, type ReactNode } from "react";

const getServerSnapshot = () => true;

export function DashboardBannerLifetime({ expiresAt, children }: { expiresAt: number; children: ReactNode }) {
  const getSnapshot = useCallback(() => Date.now() < expiresAt, [expiresAt]);
  const subscribe = useCallback((onChange: () => void) => {
    // A long registration window can exceed the browser's maximum timeout.
    let timer: number;
    function scheduleExpiry() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) onChange();
      else timer = window.setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
    }
    scheduleExpiry();
    function checkWhenVisible() {
      if (!document.hidden && Date.now() >= expiresAt) onChange();
    }
    document.addEventListener("visibilitychange", checkWhenVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkWhenVisible);
    };
  }, [expiresAt]);
  const visible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return visible ? children : null;
}
