"use client";

import Image from "next/image";
import { useSeasonalDate } from "@/components/layout/seasonal-theme-sync";
import Link from "@/components/ui/app-link";
import { CHRISTMAS_EVENT_HREF, isChristmasEventOpen } from "@/lib/game/christmas-event";
import styles from "./dashboard-christmas-shortcut.module.css";

export function DashboardChristmasShortcut({ now }: { now?: Date } = {}) {
  const seasonalDate = useSeasonalDate();
  if (!isChristmasEventOpen(now ?? seasonalDate)) return null;
  return (
    <Link href={CHRISTMAS_EVENT_HREF} prefetchOnIntent data-dashboard-christmas
      className={styles.card}>
      <Image src="/images/christmas/dashboard-village.webp" alt="" aria-hidden="true" fill
        sizes="(max-width: 640px) 100vw, (max-width: 1280px) 100vw, 1280px"
        className={styles.village} />
      <span className={styles.shade} aria-hidden="true" />
      <span className={styles.garland} aria-hidden="true" />
      <div className={styles.copy}>
        <p className={styles.date}>1er au 31 décembre</p>
        <h2 className={styles.title}>Le Noël du Peloton</h2>
        <p className={styles.description}>La tournée de Rudolphe, l’Avent et le sapin vous attendent.</p>
        <span className={styles.action}>Ouvrir Noël <span aria-hidden="true">→</span></span>
      </div>
      <Image src="/jeu/noel/experience/rudolphe-lanterne-rouge.webp" alt="" aria-hidden="true" width={1100} height={846}
        sizes="(max-width: 640px) 190px, 320px"
        className={styles.rudolphe} />
    </Link>
  );
}
