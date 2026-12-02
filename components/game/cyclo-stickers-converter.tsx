"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import type { CollectorAlbumSnapshot } from "@/lib/game/collector-album";
import {
  CYCLO_STICKERS_CONVERSION_RECIPES, countConversionCards, getConversionLastCopies,
  getCycloStickersConversionAttempt, getCycloStickersConversionStock,
  isCycloStickersConversionSelectionValid, selectCycloStickersConversionSpares,
  type CycloStickersConversionAttempt, type CycloStickersConversionIntent, type CycloStickersConversionReceipt,
  type CycloStickersConversionSource,
} from "@/lib/game/cyclo-stickers-conversion";
import type { CycloStickersMutation, CycloStickersPersistentState } from "@/lib/game/cyclo-stickers-persistence";
import { CollectorCardFace } from "./collector-card-face";
import styles from "./cyclo-stickers-converter.module.css";

const COPY = {
  fr: {
    eyebrow: "LE CONVERTISSEUR", title: "Une nouvelle chance pour tes cartes.",
    intro: "Choisis tes exemplaires libres et reçois une carte aléatoire du niveau supérieur, dans ce même album.",
    free: "Sans grelots", season: "Album S", choose: "Choisir une conversion", random: "carte aléatoire",
    bronze: "Bronze", silver: "Argent", gold: "Or", holographic: "Hors Série", available: "disponibles", cards: "cartes",
    stock: "Choisis les cartes à convertir", stockHelp: "Les exemplaires collés dans l’album ou réservés pour un échange restent protégés.",
    auto: "Sélectionner mes doubles", autoHelp: "Le choix automatique garde toujours un exemplaire de chaque carte.", clear: "Vider",
    empty: "Tu n’as pas encore de carte de cette rareté.", loose: "libres", reserved: "réservés", pasted: "Collée dans l’album",
    last: "Dernier exemplaire libre", add: "Ajouter", remove: "Retirer", selected: "Ta sélection", for: "contre", cost: "Sélectionne le nombre exact de cartes indiqué.",
    duplicate: "Le tirage peut donner une carte déjà possédée.", convert: "Convertir mes cartes", pending: "Conversion…", review: "Vérifier ma sélection",
    lastTitle: "Ces cartes n’auront plus d’exemplaire libre à coller.",
    lastHelp: "Elles ne sont pas collées dans l’album. Il faudra disposer d’un nouvel exemplaire libre pour pouvoir les coller.",
    confirm: "Confirmer et convertir", back: "Modifier ma sélection", success: "Ta nouvelle carte", new: "Nouvelle dans ta collection", spare: "Un nouvel exemplaire",
    paste: "Coller dans mon album", pastedResult: "Déjà collée dans l’album", protected: "Les cartes choisies seront consommées définitivement.",
    saved: "Conversion enregistrée. Ta nouvelle carte est disponible.", error: "La conversion n’a pas pu être confirmée. Réessaie sans modifier ta sélection.",
  },
  en: {
    eyebrow: "THE CONVERTER", title: "A new chance for your stickers.",
    intro: "Choose your available copies and receive one random sticker of the next rarity, in the same album.",
    free: "No bells needed", season: "Album S", choose: "Choose a conversion", random: "random sticker",
    bronze: "Bronze", silver: "Silver", gold: "Gold", holographic: "Special Edition", available: "available", cards: "stickers",
    stock: "Choose stickers to convert", stockHelp: "Copies pasted into the album or reserved for a trade stay protected.",
    auto: "Select my spares", autoHelp: "Automatic selection always keeps one copy of each sticker.", clear: "Clear",
    empty: "You don’t have any stickers of this rarity yet.", loose: "available", reserved: "reserved", pasted: "Pasted in the album",
    last: "Last available copy", add: "Add", remove: "Remove", selected: "Your selection", for: "for", cost: "Select exactly the number of stickers shown.",
    duplicate: "The draw may give you a sticker you already own.", convert: "Convert my stickers", pending: "Converting…", review: "Review my selection",
    lastTitle: "You will no longer have an available copy of these stickers to paste.",
    lastHelp: "They are not pasted in your album. You will need another available copy before you can paste them.",
    confirm: "Confirm and convert", back: "Change my selection", success: "Your new sticker", new: "New to your collection", spare: "An extra copy",
    paste: "Paste in my album", pastedResult: "Already pasted in the album", protected: "The selected stickers will be permanently consumed.",
    saved: "Conversion saved. Your new sticker is available.", error: "The conversion could not be confirmed. Retry without changing your selection.",
  },
};

export function CycloStickersConverter({ snapshot, state, busy, mutate, onPaste, requests }: {
  snapshot: CollectorAlbumSnapshot; state: CycloStickersPersistentState; busy: boolean;
  mutate: CycloStickersMutation; onPaste: (number: number) => void;
  requests?: { get: (intent: CycloStickersConversionIntent) => CycloStickersConversionAttempt; clear: () => void };
}) {
  const { locale } = useLocale();
  const copy = COPY[locale];
  const [source, setSource] = useState<CycloStickersConversionSource>("bronze");
  const [selection, setSelection] = useState<number[]>([]);
  const [review, setReview] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<{ receipt: CycloStickersConversionReceipt; alreadyOwned: boolean } | null>(null);
  const localAttempt = useRef<CycloStickersConversionAttempt | null>(null);
  const locked = useRef(false);
  const resultPanel = useRef<HTMLElement | null>(null);
  const outcomeId = outcome?.receipt.id;
  useEffect(() => {
    if (!outcomeId) return;
    const frame = requestAnimationFrame(() => {
      const panel = resultPanel.current;
      if (!panel) return;
      panel.focus({ preventScroll: true });
      // Immediate scrolling also respects reduced-motion preferences.
      panel.scrollIntoView({ block: "start", behavior: "auto" });
    });
    return () => cancelAnimationFrame(frame);
  }, [outcomeId]);
  const recipe = CYCLO_STICKERS_CONVERSION_RECIPES.find(row => row.source === source)!;
  const stock = useMemo(() => getCycloStickersConversionStock(snapshot.cards, state.owned, source), [snapshot.cards, state.owned, source]);
  const counts = countConversionCards(selection);
  const lastCopies = getConversionLastCopies(selection, stock);
  const valid = isCycloStickersConversionSelectionValid(selection, stock, recipe.cost);
  const pending = busy || working;
  const totalSpares = stock.reduce((total, row) => total + row.spare, 0);
  const reward = outcome && snapshot.cards.find(card => card.number === outcome.receipt.cardNumber);
  const rewardStock = reward && state.owned.find(row => row.cardNumber === reward.number);

  function choose(cards: number[]) { setSelection(cards); setReview(false); setError(""); }
  function add(number: number, available: number) {
    if (pending || selection.length >= recipe.cost || (counts.get(number) ?? 0) >= available) return;
    choose([...selection, number]);
  }
  function remove(number: number) {
    if (pending) return;
    const index = selection.indexOf(number);
    choose(selection.filter((_, position) => position !== index));
  }
  async function convert() {
    if (pending || locked.current || !valid) return;
    if (lastCopies.length > 0 && !review) { setReview(true); return; }
    locked.current = true; setWorking(true); setError("");
    try {
      const intent = {
        editionId: state.edition.id, directorId: state.directorId, source, cards: selection,
      };
      const request = requests ? requests.get(intent)
        : (localAttempt.current = getCycloStickersConversionAttempt(localAttempt.current, intent));
      const receipt: { value: CycloStickersConversionReceipt | null } = { value: null };
      const next = await mutate("convert_current_cyclo_stickers_cards", {
        p_edition: state.edition.id, p_source_rarity: source, p_card_numbers: [...selection].sort((a, b) => a - b),
        p_request_id: request.requestId, p_expected_director_id: state.directorId,
      }, copy.saved, reason => setError(reason), undefined, value => { receipt.value = value; });
      if (next && receipt.value) {
        const received = receipt.value;
        setOutcome({ receipt: received, alreadyOwned: state.owned.some(row => row.cardNumber === received.cardNumber && row.quantity > 0) });
        if (requests) requests.clear();
        else localAttempt.current = null;
        choose([]);
      }
    } catch { setError(copy.error); }
    finally { locked.current = false; setWorking(false); }
  }

  return <section className={styles.converter} aria-label={copy.eyebrow} data-album-converter>
    <header className={styles.heading}>
      <div><p>{copy.eyebrow}</p><h2>{copy.title}</h2><span>{copy.intro}</span></div>
      <div className={styles.free}><span aria-hidden="true">↗</span><strong>{copy.free}</strong><small>{copy.season}{snapshot.sourceSeason}</small></div>
    </header>
    <div className={styles.recipes} role="group" aria-label={copy.choose}>
      {CYCLO_STICKERS_CONVERSION_RECIPES.map(value => {
        const available = getCycloStickersConversionStock(snapshot.cards, state.owned, value.source).reduce((total, row) => total + row.available, 0);
        return <button key={value.source} type="button" className={styles.recipe} data-rarity={value.source} aria-pressed={source === value.source} disabled={pending}
          onClick={() => { setSource(value.source); choose([]); setOutcome(null); }}>
          <div className={styles.recipeArt} aria-hidden="true"><i /><i /><i /><span>→</span><b data-rarity={value.target} /></div>
          <strong>{value.cost} {copy[value.source]} <span>→</span> 1 {copy[value.target]}</strong>
          <small>{available} {copy.available} <span>·</span> {copy.random}</small>
        </button>;
      })}
    </div>
    <div className={styles.workspace}>
      <section className={styles.stock} aria-label={copy.stock}>
        <div className={styles.stockHeading}><div><h3>{copy.stock}</h3><p>{copy.stockHelp}</p></div><b>{selection.length} / {recipe.cost}</b></div>
        <div className={styles.tools}><button type="button" disabled={pending || totalSpares === 0} onClick={() => choose(selectCycloStickersConversionSpares(stock, recipe.cost))}>{copy.auto}</button>
          <button type="button" disabled={pending || selection.length === 0} onClick={() => choose([])}>{copy.clear}</button></div>
        <p className={styles.autoHelp}>{copy.autoHelp}</p>
        {stock.length === 0 ? <p className={styles.empty}>{copy.empty}</p> : <ul className={styles.inventory}>
          {stock.map(row => {
            const selected = counts.get(row.card.number) ?? 0;
            return <li key={row.card.number} data-selected={selected > 0} data-rarity={source}>
              <span className={styles.number} aria-hidden="true">{String(row.card.number).padStart(2, "0")}</span>
              <div className={styles.cardCopy}><strong>{row.card.name}</strong><span>{row.available} {copy.loose}{row.reserved > 0 ? ` · ${row.reserved} ${copy.reserved}` : ""}</span>
                {row.pasted ? <small>{copy.pasted}</small> : row.available === 1 ? <small className={styles.lastCopy}>{copy.last}</small> : null}</div>
              <div className={styles.counter}><button type="button" aria-label={`${copy.remove} #${String(row.card.number).padStart(2, "0")} · ${row.card.name}`} disabled={pending || selected === 0} onClick={() => remove(row.card.number)}>−</button>
                <output aria-label={`${copy.selected} · ${row.card.name}`}>{selected}</output>
                <button type="button" aria-label={`${copy.add} #${String(row.card.number).padStart(2, "0")} · ${row.card.name}`} disabled={pending || selection.length >= recipe.cost || selected >= row.available} onClick={() => add(row.card.number, row.available)}>+</button></div>
            </li>;
          })}
        </ul>}
      </section>
      <aside className={styles.summary}>
        <div className={styles.order} data-rarity={recipe.target}>
          <p>{copy.selected}</p><div className={styles.exchange}><strong>{selection.length}<small> / {recipe.cost} {copy[source]}</small></strong><span>{copy.for}</span><b>1 {copy[recipe.target]}</b></div>
          <progress aria-label={copy.selected} value={selection.length} max={recipe.cost} />
          <p className={styles.explanation}>{copy.duplicate}</p>
          {review && lastCopies.length > 0 ? <div className={styles.review} role="alert"><strong>{copy.lastTitle}</strong><p>{copy.lastHelp}</p><ul>{lastCopies.map(row => <li key={row.card.number}>#{String(row.card.number).padStart(2, "0")} · {row.card.name}</li>)}</ul></div> : null}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <button className={styles.convert} type="button" disabled={pending || !valid} aria-busy={pending} onClick={() => void convert()}>{pending ? copy.pending : review ? copy.confirm : lastCopies.length > 0 ? copy.review : copy.convert}</button>
          {review ? <button className={styles.back} type="button" disabled={pending} onClick={() => setReview(false)}>{copy.back}</button> : null}
          <small className={styles.footnote}>{valid ? copy.protected : copy.cost}</small>
        </div>
        {reward && outcome ? <section ref={resultPanel} tabIndex={-1} aria-label={copy.success} className={styles.reward} role="status" aria-live="polite" key={outcome.receipt.id}>
          <p>{copy.success}</p><strong>{outcome.alreadyOwned ? copy.spare : copy.new}</strong>
          <div className={styles.rewardCard}><CollectorCardFace card={reward} season={snapshot.sourceSeason} /></div>
          {!rewardStock?.pasted ? <button type="button" disabled={pending || (rewardStock?.quantity ?? 0) - (rewardStock?.reserved ?? 0) < 1} onClick={() => onPaste(reward.number)}>{copy.paste}</button> : <small>{copy.pastedResult}</small>}
        </section> : <div className={styles.preview} data-rarity={recipe.target} aria-hidden="true"><div className={styles.mystery}>?</div><span>{copy[recipe.target]}</span><small>{copy.random}</small></div>}
      </aside>
    </div>
  </section>;
}
