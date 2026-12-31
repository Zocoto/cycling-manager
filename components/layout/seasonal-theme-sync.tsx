"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getActiveSiteTheme, HALLOWEEN_SITE_THEME, CHRISTMAS_SITE_THEME, nextSiteThemeCheckDelay } from "@/lib/site-theme";

const SeasonalDate = createContext<Date | undefined>(undefined);

/** One server-based clock for the theme and seasonal entries, including cached pages. */
export function useSeasonalDate() {
  return useContext(SeasonalDate);
}

export function SeasonalThemeSync({ serverTime, children }: { serverTime: number; children: ReactNode }) {
  const [date, setDate] = useState(() => new Date(serverTime));
  useEffect(() => {
    if ((!HALLOWEEN_SITE_THEME.enabled || !HALLOWEEN_SITE_THEME.window) && !CHRISTMAS_SITE_THEME.enabled) return;
    const mountedAt = performance.now();
    const wallTime = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
      clearTimeout(timer);
      // Some mobile browsers pause performance.now() while the device sleeps.
      const now = new Date(serverTime + Math.max(performance.now() - mountedAt, Date.now() - wallTime));
      const theme = getActiveSiteTheme(now);
      if (theme) document.documentElement.dataset.siteTheme = theme;
      else delete document.documentElement.dataset.siteTheme;
      setDate(previous => Math.floor(previous.getTime() / 3600000) === Math.floor(now.getTime() / 3600000) ? previous : now);
      timer = setTimeout(sync, nextSiteThemeCheckDelay(now));
    }
    function onVisible() { if (!document.hidden) sync(); }
    sync();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", sync);
    };
  }, [serverTime]);
  return <SeasonalDate.Provider value={date}>{children}</SeasonalDate.Provider>;
}
