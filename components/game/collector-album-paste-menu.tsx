"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import type { CollectorCard } from "@/lib/game/collector-album";
import styles from "./collector-album-paste-menu.module.css";

type PasteListProps = {
  cards: readonly CollectorCard[];
  ready: boolean;
  onPaste: (card: CollectorCard) => void;
  onView: (card: CollectorCard) => void;
};

function PasteList({ cards, ready, onPaste, onView, en }: PasteListProps & { en: boolean }) {
  return <ul className={styles.list}>
    {cards.map(card => <li key={card.number} className={styles.row}>
      <span className={styles.number} aria-hidden="true">{String(card.number).padStart(2, "0")}</span>
      <div className={styles.identity}><strong>{card.name}</strong><span>{card.country}</span></div>
      <div className={styles.actions}>
        <button type="button" className={styles.view} onClick={() => onView(card)}>{en ? "View page" : "Voir la page"}</button>
        <button type="button" className={styles.paste} disabled={!ready} aria-label={`${en ? "Paste" : "Coller"} ${card.name}`} onClick={() => onPaste(card)}>{en ? "Paste" : "Coller"}</button>
      </div>
    </li>)}
  </ul>;
}

export function CollectorAlbumPastePanel(props: PasteListProps) {
  const { locale } = useLocale();
  const en = locale === "en";
  const headingId = useId();

  return <section className={`${styles.panel} ${styles.inlinePanel}`} aria-labelledby={headingId} data-album-paste-panel="true">
    <header className={styles.heading}>
      <h2 id={headingId}>{en ? "Stickers to paste" : "Cartes à coller"}</h2>
    </header>
    {props.cards.length > 0 ? <PasteList {...props} en={en} /> : (
      <p className={styles.empty}>{en ? "No stickers to paste in this edition." : "Aucune vignette prête à coller dans cette édition."}</p>
    )}
  </section>;
}

export function CollectorAlbumPasteMenu({ cards, ready, onPaste, onView, initialOpen = false }: PasteListProps & { initialOpen?: boolean }) {
  const { locale } = useLocale();
  const en = locale === "en";
  const [open, setOpen] = useState(initialOpen);
  const hasCards = cards.length > 0;
  const showPanel = open && hasCards;
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showPanel) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showPanel]);

  const view = (card: CollectorCard) => {
    setOpen(false);
    onView(card);
  };

  return <div ref={root} className={styles.menu} data-album-paste-menu="true">
    <button
      ref={trigger}
      type="button"
      className={`${styles.trigger}${cards.length > 0 ? ` ${styles.available}` : ""}`}
      aria-expanded={showPanel}
      aria-controls={showPanel ? panelId : undefined}
      aria-label={`${en ? "Stickers to paste" : "Cartes à coller"} (${cards.length})`}
      disabled={!ready || !hasCards}
      onClick={() => setOpen(previous => !previous)}
    >
      <svg aria-hidden="true" viewBox="0 0 20 22" fill="none"><path d="M3 1h14v15l-5 5H3z" stroke="currentColor" strokeWidth="1.7"/><path d="M12 21v-5h5M6 6h8M6 10h8" stroke="currentColor" strokeWidth="1.5"/></svg>
      {en ? "To paste" : "À coller"}
      {hasCards ? <span className={styles.count} aria-hidden="true">{cards.length}</span> : null}
    </button>
    {showPanel ? <section id={panelId} className={styles.panel} aria-label={en ? "Stickers ready to paste" : "Cartes prêtes à coller"}>
      <header className={styles.heading}>
        <h2>{en ? "Stickers to paste" : "Cartes à coller"}</h2>
        <button type="button" className={styles.close} aria-label={en ? "Close stickers to paste" : "Fermer les cartes à coller"} onClick={() => { setOpen(false); trigger.current?.focus(); }}>×</button>
      </header>
      <PasteList cards={cards} ready={ready} onPaste={onPaste} onView={view} en={en} />
    </section> : null}
  </div>;
}
