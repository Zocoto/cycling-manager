"use client";

import { useLocale } from "@/components/i18n/locale-provider";
import Link from "@/components/ui/app-link";
import { useCycloStickersPendingIncomingCount } from "./game-header-indicators-provider";
import styles from "./cyclo-stickers-library.module.css";

export function CycloStickersLibraryInboxLink({ initialCount }: { initialCount: number }) {
  const { locale } = useLocale();
  const pendingIncomingCount = useCycloStickersPendingIncomingCount(initialCount);
  if (pendingIncomingCount <= 0) return null;

  return <Link className={styles.incomingLink} href="/jeu/album?onglet=echanges&vue=recues" data-library-received-offers="true">
    <span aria-hidden="true">⇄</span> {locale === "en" ? "Incoming offers" : "Propositions reçues"} <strong>{pendingIncomingCount}</strong>
  </Link>;
}
