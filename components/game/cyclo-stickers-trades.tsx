"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import Link from "@/components/ui/app-link";
import { getCollectorCardRarity, type CollectorAlbumSnapshot } from "@/lib/game/collector-album";
import { getCrossSeasonReceivedCards, groupStickerReferences, isCycloStickersTradeWorkspace,
  legacyTradeWorkspace, sortStickerReferences, stickerReference, stickerReferenceKey } from "@/lib/game/cyclo-stickers-cross-trades";
import { cycloStickersEditionHref } from "@/lib/game/cyclo-stickers-library";
import { createCycloStickersTradeRequestIds } from "@/lib/game/cyclo-stickers-persistent-view";
import { notifyCycloStickersTradesChanged } from "@/lib/game/cyclo-stickers-booster-sync";
import type { CycloStickersCardReference as Ref, CycloStickersCrossCollector, CycloStickersCrossTrade,
  CycloStickersMutation, CycloStickersPersistentState, CycloStickersSeasonCard, CycloStickersTradeStatus,
  CycloStickersTradeWorkspace } from "@/lib/game/cyclo-stickers-persistence";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { RiderAvatar } from "./rider-avatar";
import { COPY } from "./cyclo-stickers-trade-copy";
import styles from "./cyclo-stickers-trades.module.css";

// Only the condensed collector previews are shortened. The picker shows all available spares.
const MATCH_PREVIEW_SIZE = 3;
type Stock = CycloStickersSeasonCard & { quantity: number };
type GroupedSelection = ReadonlyMap<string, Ref & { quantity: number }>;
type ReceivedSticker = ReturnType<typeof getCrossSeasonReceivedCards>[number];
type SearchResult = { key: string; collectors: CycloStickersCrossCollector[]; failed?: true };
function fitsStock(items: GroupedSelection, stock: readonly Stock[]) {
  if (!items.size) return false;
  const available = new Map(stock.map(row => [stickerReferenceKey(row), row.quantity]));
  for (const [key, { quantity }] of items) {
    if (quantity > (available.get(key) ?? 0)) return false;
  }
  return true;
}

function getPasteableKeys(owned: CycloStickersTradeWorkspace["owned"]) {
  return new Set(owned.filter(row => !row.pasted && row.quantity > row.reserved).map(stickerReferenceKey));
}

export function getNewlyPasteableTradeItems(
  received: readonly Ref[],
  previousOwned: CycloStickersTradeWorkspace["owned"],
  currentOwned: CycloStickersTradeWorkspace["owned"],
) {
  const previous = getPasteableKeys(previousOwned);
  const current = getPasteableKeys(currentOwned);
  return received.filter(item => {
    const key = stickerReferenceKey(item);
    return current.has(key) && !previous.has(key);
  });
}

export function CycloStickersTrades({ snapshot, state, busy, mutate, initialTarget, wanted,
  initialOffer = null, initialView = "compose", initialPendingIncomingCount, onViewBoosters, onWorkspaceChange }: {
  snapshot: CollectorAlbumSnapshot; state: CycloStickersPersistentState; busy: boolean; mutate: CycloStickersMutation;
  initialTarget: number | null; wanted: readonly number[]; initialOffer?: number | null;
  initialView?: "compose" | "inbox"; onViewBoosters?: () => void;
  initialPendingIncomingCount?: number;
  onWorkspaceChange?: (workspace: CycloStickersTradeWorkspace) => void;
}) {
  const { locale } = useLocale();
  const t = COPY[locale];
  const id = useId();
  const request = useRef(createCycloStickersTradeRequestIds());
  const operation = useRef(false);
  const mounted = useRef(true);
  const revision = useRef(0);
  const workspaceListener = useRef(onWorkspaceChange);
  useEffect(() => { workspaceListener.current = onWorkspaceChange; }, [onWorkspaceChange]);
  const catalogueCache = useRef<Record<string, CollectorAlbumSnapshot>>({ [snapshot.edition]: snapshot });
  const catalogueRequests = useRef(new Set<string>());
  const [catalogues, setCatalogues] = useState<Record<string, CollectorAlbumSnapshot>>(() => ({ [snapshot.edition]: snapshot }));
  const [catalogueErrors, setCatalogueErrors] = useState<Record<string, boolean>>({});
  const [workspace, setWorkspace] = useState(() => legacyTradeWorkspace(snapshot, state));
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceError, setWorkspaceError] = useState(false);
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [view, setView] = useState(initialView);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [acceptedPasteItems, setAcceptedPasteItems] = useState<Ref[]>([]);
  const [scope, setScope] = useState<"missing" | "saved" | "selected">(initialTarget ? "selected" : "missing");
  const [give, setGive] = useState<Ref[]>(() => initialOffer && state.owned.some(row => row.cardNumber === initialOffer && row.quantity - 1 - row.reserved > 0)
    ? [{ editionId: state.edition.id, cardNumber: initialOffer }] : []);
  const [receive, setReceive] = useState<Ref[]>([]);
  const [recipient, setRecipient] = useState("");
  const [query, setQuery] = useState("");
  const [manualQuery, setManualQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [offerError, setOfferError] = useState("");
  const [responseError, setResponseError] = useState<{ id: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const composePanel = useRef<HTMLDivElement>(null);
  const focusCompose = useRef(false);
  const blocked = busy || submitting || !workspaceReady;
  const incomingCount = workspaceReady ? workspace.incomingOffers.length : initialPendingIncomingCount ?? workspace.incomingOffers.length;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let listening = true;
    const version = ++revision.current;
    void (async () => {
      try {
        const response = await createSupabaseBrowserClient().rpc("get_current_cyclo_stickers_trade_inventory");
        if (response.error || !isCycloStickersTradeWorkspace(response.data, state.directorId)) throw new Error("Invalid trade inventory");
        if (!listening || version !== revision.current) return;
        setWorkspace(response.data); setWorkspaceReady(true); setWorkspaceError(false);
        workspaceListener.current?.(response.data);
        notifyCycloStickersTradesChanged(response.data.incomingOffers.length);
      } catch {
        if (listening && version === revision.current) setWorkspaceError(true);
      }
    })();
    return () => { listening = false; };
  }, [state.directorId, refreshAttempt, initialPendingIncomingCount]);

  const editions = useMemo(() => new Map(workspace.editions.map(edition => [edition.editionId, edition])), [workspace.editions]);
  const availableDuplicates = useMemo(() => workspace.owned.flatMap(row => {
    const quantity = row.quantity - 1 - row.reserved;
    return quantity > 0 ? [{ ...row, quantity }] : [];
  }), [workspace.owned]);
  const cardsByEdition = useMemo(() => new Map(Object.entries(catalogues).map(([editionId, catalogue]) =>
    [editionId, new Map(catalogue.cards.map(card => [card.number, card]))])), [catalogues]);
  const cardFor = (ref: Ref) => cardsByEdition.get(ref.editionId)?.get(ref.cardNumber);
  const stock: Stock[] = availableDuplicates.filter(cardFor);
  const groupedGive = useMemo(() => groupStickerReferences(give), [give]);
  const groupedReceive = useMemo(() => groupStickerReferences(receive), [receive]);
  const validGive = fitsStock(groupedGive, stock);
  const wantedScope = useMemo(() => {
    if (scope === "selected") return initialTarget ? [{ editionId: state.edition.id, cardNumber: initialTarget }] : null;
    if (scope === "saved") return wanted.length ? wanted.map(cardNumber => ({ editionId: state.edition.id, cardNumber })) : null;
    return [];
  }, [scope, initialTarget, wanted, state.edition.id]);
  const searchKey = workspaceReady && validGive && wantedScope
    ? JSON.stringify([sortStickerReferences(give), wantedScope, manualQuery, attempt]) : null;
  const currentResult = result?.key === searchKey ? result : null;
  const searching = view === "compose" && Boolean(searchKey && !currentResult);
  const selected = currentResult?.collectors.find(collector => collector.directorId === recipient);
  const receiveStock = selected?.availableCards.filter(card => card.quantity > 0 &&
    !groupedGive.has(stickerReferenceKey(card)) && cardFor(card)) ?? [];
  const canSend = workspaceReady && validGive && selected && fitsStock(groupedReceive, receiveStock);
  const neededEditions = useMemo(() => {
    const refs = view === "compose"
      ? [...availableDuplicates, ...(currentResult?.collectors.flatMap(collector => collector.directorId === recipient
        ? collector.availableCards : collector.availableCards.slice(0, MATCH_PREVIEW_SIZE)) ?? [])]
      : [...workspace.incomingOffers, ...workspace.outgoingOffers, ...(historyOpen ? workspace.history : [])]
        .flatMap(offer => [...offer.giveItems, ...offer.receiveItems]);
    return [...new Set(refs.map(ref => ref.editionId))];
  }, [view, availableDuplicates, currentResult, recipient, historyOpen, workspace.incomingOffers, workspace.outgoingOffers, workspace.history]);
  const catalogueFailed = neededEditions.some(editionId => catalogueErrors[editionId]);
  const catalogueLoading = ({ editionId }: Ref) => !catalogues[editionId] && !catalogueErrors[editionId];

  useEffect(() => {
    for (const editionId of neededEditions) {
      const summary = editions.get(editionId);
      if (!summary || catalogueCache.current[editionId] || catalogueRequests.current.has(editionId) || catalogueErrors[editionId]) continue;
      catalogueRequests.current.add(editionId);
      void (async () => {
        try {
          const response = await createSupabaseBrowserClient().rpc("get_cyclo_stickers_catalogue", { p_edition: editionId });
          const next = response.data?.snapshot as CollectorAlbumSnapshot | undefined;
          if (response.error || response.data?.editionId !== editionId || !next || next.edition !== editionId ||
            next.sourceSeason !== summary.sourceSeason || next.collectionSeason !== summary.collectionSeason ||
            next.sourceSeasonId !== summary.sourceSeasonId || !Array.isArray(next.cards) || next.cards.length !== summary.totalCards ||
            new Set(next.cards.map(card => card.number)).size !== next.cards.length ||
            next.cards.some(card => !Number.isInteger(card.number) || card.number < 1 || typeof card.name !== "string")) throw new Error("Invalid edition catalogue");
          if (!mounted.current) return;
          catalogueCache.current = { ...catalogueCache.current, [editionId]: next };
          setCatalogues(catalogueCache.current);
        } catch { if (mounted.current) setCatalogueErrors(current => ({ ...current, [editionId]: true })); }
        finally { catalogueRequests.current.delete(editionId); }
      })();
    }
  }, [neededEditions, editions, catalogueErrors]);

  const pasteable = acceptedPasteItems.length > 0 ? getPasteableKeys(workspace.owned) : null;
  const pasteEditions = [...new Set(acceptedPasteItems.filter(item => pasteable?.has(stickerReferenceKey(item))).map(item => item.editionId))]
    .map(editionId => editions.get(editionId)).filter(edition => edition !== undefined);
  const seasonFor = (ref: Ref) => editions.get(ref.editionId)?.sourceSeason;
  const cardLabel = (ref: Ref, quantity = 1) => {
    const card = cardFor(ref);
    const label = [`S${seasonFor(ref) ?? "?"}`, `#${String(ref.cardNumber).padStart(2, "0")}`, card?.name, card?.stickerTitle].filter(Boolean).join(" · ");
    return quantity > 1 ? `${quantity} × ${label}` : label;
  };
  const cardWithRarity = (ref: Ref, quantity = 1) => {
    const card = cardFor(ref);
    const label = cardLabel(ref, quantity);
    return card ? `${label} · ${t[getCollectorCardRarity(card)]}` : label;
  };
  const describe = (items: readonly Ref[]) => [...groupStickerReferences(items).values()]
    .map(item => cardWithRarity(item, item.quantity)).join(" + ");

  useEffect(() => {
    if (view !== "compose" || !searchKey || !wantedScope || currentResult || busy || submitting) return;
    let listening = true;
    void (async () => {
      try {
        const response = await createSupabaseBrowserClient().rpc("search_cyclo_stickers_cross_season_matches", {
          p_give: sortStickerReferences(give), p_wanted: wantedScope, p_query: manualQuery, p_limit: 20,
        });
        if (response.error || !Array.isArray(response.data)) throw new Error("Trade search unavailable");
        if (listening) setResult({ key: searchKey, collectors: response.data as CycloStickersCrossCollector[] });
      } catch { if (listening) setResult({ key: searchKey, collectors: [], failed: true }); }
    })();
    return () => { listening = false; };
  }, [view, searchKey, currentResult, busy, submitting, give, wantedScope, manualQuery]);

  function applyWorkspace(next: CycloStickersTradeWorkspace) {
    if (!mounted.current || !isCycloStickersTradeWorkspace(next, state.directorId)) return;
    revision.current += 1;
    setWorkspace(next); setWorkspaceReady(true); setWorkspaceError(false);
    workspaceListener.current?.(next);
  }
  function clearSelection() { setResult(null); setRecipient(""); setReceive([]); setOfferError(""); }
  function changeOffer(next: Ref[]) { setGive(next); setManualQuery(""); clearSelection(); }
  function chooseCollector(collector: CycloStickersCrossCollector) {
    if (recipient === collector.directorId) return;
    const first = collector.availableCards.find(card => card.quantity > 0 && !groupedGive.has(stickerReferenceKey(card)));
    setRecipient(collector.directorId);
    setReceive(first ? [stickerReference(first)] : []);
    setOfferError("");
  }
  function focusOfferPicker() {
    const target = composePanel.current?.querySelector<HTMLElement>("[data-trade-start-target]:not(:disabled)") ?? composePanel.current;
    target?.focus();
  }
  useEffect(() => {
    if (view === "compose" && focusCompose.current) { focusCompose.current = false; focusOfferPicker(); }
  }, [view]);
  function startTrade() { if (view === "compose") focusOfferPicker(); else { focusCompose.current = true; setView("compose"); } }

  async function sendOffer() {
    if (!canSend || blocked || searching || operation.current) return;
    operation.current = true; setSubmitting(true); setOfferError("");
    const sortedGive = sortStickerReferences(give), sortedReceive = sortStickerReferences(receive);
    const requestId = request.current.forOffer(JSON.stringify([state.edition.id, recipient, sortedGive, sortedReceive]));
    let confirmedStatus: CycloStickersTradeStatus | undefined;
    try {
      const next = await mutate("propose_cyclo_stickers_cross_season_trade", {
        p_view_edition: state.edition.id, p_expected_director_id: state.directorId,
        p_request_id: requestId, p_recipient_id: recipient, p_give: sortedGive, p_receive: sortedReceive,
      }, () => confirmedStatus === "accepted" ? t.acceptedNotice : confirmedStatus === "expired" ? t.expiredNotice
        : confirmedStatus === "cancelled" || confirmedStatus === "declined" ? t.closedNotice : t.sent,
      setOfferError, (next, receipt) => { confirmedStatus = receipt?.status; applyWorkspace(next); });
      if (!next || !mounted.current) return;
      request.current.confirmed(requestId); changeOffer([]); setView("inbox");
    } finally { operation.current = false; if (mounted.current) setSubmitting(false); }
  }
  async function respond(offer: CycloStickersCrossTrade, response: "accept" | "decline" | "cancel") {
    if (operation.current || blocked) return;
    operation.current = true; setSubmitting(true); setResponseError(null);
    let confirmedStatus: CycloStickersTradeStatus | undefined;
    try {
      await mutate("respond_cyclo_stickers_cross_season_trade", {
        p_view_edition: state.edition.id, p_expected_director_id: state.directorId, p_offer_id: offer.id, p_response: response,
        p_expected_give: sortStickerReferences(offer.giveItems), p_expected_receive: sortStickerReferences(offer.receiveItems),
      }, () => confirmedStatus === "accepted" ? t.acceptedNotice : confirmedStatus === "expired" ? t.expiredNotice : t.closedNotice,
      message => setResponseError({ id: offer.id, message }), (next, receipt) => {
        confirmedStatus = receipt?.status;
        if (mounted.current && response === "accept" && confirmedStatus === "accepted") {
          const newlyPasteable = getNewlyPasteableTradeItems(offer.giveItems, workspace.owned, next.owned);
          if (newlyPasteable.length > 0) setAcceptedPasteItems(previous => [...previous, ...newlyPasteable]);
        }
        applyWorkspace(next);
      });
    } finally { operation.current = false; if (mounted.current) setSubmitting(false); }
  }

  function rarityBadge(rarity: ReturnType<typeof getCollectorCardRarity>) {
    return <b className={styles.rarity} data-rarity={rarity}>{t[rarity]}</b>;
  }
  function picker(entries: readonly Stock[], values: readonly Ref[], change: (next: Ref[]) => void, offering = false) {
    const selection = offering ? groupedGive : groupedReceive;
    return <ul className={styles.picker}>{entries.map(row => {
      const card = cardFor(row);
      if (!card) return null;
      const count = selection.get(stickerReferenceKey(row))?.quantity ?? 0, rarity = getCollectorCardRarity(card);
      return <li key={stickerReferenceKey(row)} className={styles.sticker} data-rarity={rarity} data-selected={count > 0}>
        <button type="button" className={styles.cardButton} data-trade-start-target={offering || undefined}
          aria-label={locale === "en" ? `Add ${cardWithRarity(row)}` : `Ajouter ${cardWithRarity(row)}`}
          disabled={blocked || count >= row.quantity} onClick={() => change([...values, stickerReference(row)])}>
          <span className={styles.portrait} aria-hidden="true">{card.kind ? <span className={`fi fi-${card.countryCode.toLowerCase()}`} />
            : <RiderAvatar profileKey={card.avatarProfileKey} seed={card.avatarSeed} riderId={card.id} age={card.age} jersey={card.jersey} renderMode="compact" className={styles.avatar} />}</span>
          <span className={styles.identity}><strong>{card.name}</strong><small><b className={styles.season}>S{seasonFor(row)}</b> #{String(row.cardNumber).padStart(2, "0")} {rarityBadge(rarity)} ×{row.quantity}</small>
            {card.stickerTitle ? <small>{card.stickerTitle}</small> : null}</span>
          <span className={styles.add}>{offering && !values.length ? t.find : <span className={styles.addText}>{t.add}</span>} <span aria-hidden="true">+</span></span>
        </button>
        {count > 0 ? <div className={styles.quantity}><button type="button" disabled={blocked}
          aria-label={locale === "en" ? `Remove ${cardWithRarity(row)}` : `Retirer ${cardWithRarity(row)}`} onClick={() => {
            const index = values.findLastIndex(item => stickerReferenceKey(item) === stickerReferenceKey(row));
            change(values.filter((_, position) => position !== index));
          }}>−</button><output>{count}</output></div> : null}
      </li>;
    })}</ul>;
  }
  function tradeSide(title: string, count: number, rows: Iterable<(Ref & { quantity: number }) | ReceivedSticker>) {
    return <div><dt>{title} <span>{count}</span></dt><dd>
      <ul className={styles.tradeCards}>{Array.from(rows, row => {
        const card = cardFor(row);
        return <li key={stickerReferenceKey(row)}>
          {card ? rarityBadge(getCollectorCardRarity(card)) : null}
          <span>{cardLabel(row, row.quantity)}</span>
          {"newForCollection" in row ? <small className={styles.collectionStatus} data-owned={!row.newForCollection}>
            {row.newForCollection ? t.newForYou : t.alreadyOwned}
            {row.newForCollection && row.duplicateQuantity > 0 ? locale === "en" ? ` · ${row.duplicateQuantity} spare${row.duplicateQuantity > 1 ? "s" : ""}` : ` · ${row.duplicateQuantity} double${row.duplicateQuantity > 1 ? "s" : ""}` : null}
          </small> : null}
        </li>;
      })}</ul>
    </dd></div>;
  }
  function receipt(offer: CycloStickersCrossTrade, outgoing: boolean) {
    const givenItems = outgoing ? offer.giveItems : offer.receiveItems;
    const receivedItems = outgoing ? offer.receiveItems : offer.giveItems;
    const received = getCrossSeasonReceivedCards(receivedItems, workspace.owned);
    const duplicates = received.reduce((sum, card) => sum + card.duplicateQuantity, 0);
    const warningId = `${id}-${offer.id}-duplicates`;
    const fullyDescribed = [...offer.giveItems, ...offer.receiveItems].every(item => cardFor(item));
    return <article className={styles.receipt} key={offer.id}>
      <h4>{outgoing ? offer.toName : offer.fromName}</h4><dl>
        {tradeSide(t.youGive, givenItems.length, groupStickerReferences(givenItems).values())}
        {tradeSide(t.youReceive, receivedItems.length, received)}
      </dl>
      {!fullyDescribed ? <p role="status">{t.loadingCatalogue}</p> : null}
      {duplicates > 0 ? <aside className={styles.duplicateWarning} id={warningId} role="note"><span aria-hidden="true">!</span>
        <div><strong>{locale === "en" ? `You will receive ${duplicates} spare ${duplicates > 1 ? "copies" : "copy"}.` : `Tu recevras ${duplicates} exemplaire${duplicates > 1 ? "s" : ""} en double.`}</strong><p>{t.duplicateHelp}</p></div></aside> : null}
      <div className={styles.receiptActions}>{outgoing
        ? <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void respond(offer, "cancel")}>{t.cancel}</button>
        : <><button type="button" className={styles.primary} aria-describedby={duplicates > 0 ? warningId : undefined} disabled={blocked || !fullyDescribed} onClick={() => void respond(offer, "accept")}>{t.accept}</button>
          <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void respond(offer, "decline")}>{t.decline}</button></>}</div>
      {responseError?.id === offer.id ? <p className={styles.actionError} role="alert">{responseError.message}</p> : null}
    </article>;
  }

  return <section className={styles.desk} aria-label={t.heading} data-album-trade-composer="" tabIndex={-1}>
    <header className={styles.header}><h2>{t.heading}</h2><div className={styles.switcher}>
      <button type="button" className={incomingCount > 0 ? styles.inboxPending : undefined} aria-controls={`${id}-inbox`} aria-pressed={view === "inbox"}
        aria-label={incomingCount > 0 ? `${t.inbox} · ${t.incoming} (${incomingCount})` : undefined} onClick={() => setView("inbox")}>
        {t.inbox}{incomingCount > 0 ? <span className={styles.incomingBadge} aria-hidden="true" data-trade-inbox-count="true">{incomingCount}</span> : null}
      </button>
      <button type="button" className={incomingCount > 0 ? undefined : styles.start} aria-controls={`${id}-compose`} onClick={startTrade}><span aria-hidden="true">＋</span> {t.compose}</button>
    </div></header>
    {view === "inbox" && pasteEditions.length > 0 ? <nav className={styles.pasteActions} aria-label={locale === "en" ? "Stickers to paste" : "Cartes à coller"}>
      {pasteEditions.map(edition => <Link key={edition.editionId} scroll href={`${cycloStickersEditionHref(edition.editionId)}&vue=coller`}>
        {locale === "en" ? "To paste" : "À coller"} <span>S{edition.sourceSeason}</span>
      </Link>)}
    </nav> : null}
    {!workspaceReady && !workspaceError ? <p role="status" className={styles.empty}>{t.loadingStock}</p> : null}
    {workspaceError || catalogueFailed ? <div className={styles.retry}><p role="alert">{t.stockUnavailable}</p>
      <button type="button" className={styles.secondary} disabled={busy || submitting} onClick={() => {
        setCatalogueErrors({});
        setRefreshAttempt(value => value + 1);
      }}>{t.retryStock}</button></div> : null}
    {view === "compose" ? <div ref={composePanel} id={`${id}-compose`} className={styles.workbench} tabIndex={-1}>
      <fieldset className={styles.step} disabled={blocked}><legend>{t.offered} <span>{t.givenTo} · {give.length}</span></legend>
        {availableDuplicates.some(catalogueLoading) ? <p role="status">{t.loadingCatalogue}</p> : null}
        {stock.length ? <><p>{give.length ? t.chooseOffer : t.intro}</p>{picker(stock, give, changeOffer, true)}</>
          : workspaceReady && !availableDuplicates.length ? <div className={styles.emptyStock}><p><strong>{t.emptyStock}</strong></p><p>{t.emptyStockHelp}</p>
            {onViewBoosters ? <button type="button" className={styles.primary} data-trade-start-target onClick={onViewBoosters}>{t.openBoosters}</button>
              : <Link className={styles.primary} data-trade-start-target scroll href={`${cycloStickersEditionHref(state.edition.id)}&onglet=boosters`}>{t.openBoosters}</Link>}</div> : null}
        {stock.length && (initialTarget || wanted.length || wantedScope === null) ? <div className={styles.searchTools}>
          <label>{t.searchOptions}<select value={scope} onChange={event => { setScope(event.target.value as typeof scope); setManualQuery(""); clearSelection(); }}>
            <option value="missing">{t.missing}</option>{wanted.length ? <option value="saved">{t.saved} ({wanted.length})</option> : null}
            {initialTarget ? <option value="selected">{t.selected} · {cardWithRarity({ editionId: state.edition.id, cardNumber: initialTarget })}</option> : null}
            {wantedScope === null ? <option value={scope} disabled>{scope === "saved" ? t.saved : t.selected}</option> : null}
          </select></label></div> : null}
        {validGive ? <details className={styles.manual}><summary>{t.manualTitle}</summary><form className={styles.searchTools} onSubmit={event => {
          event.preventDefault(); if (!query.trim()) return; setManualQuery(query.trim()); setAttempt(value => value + 1); clearSelection();
        }}><label>{t.name}<input value={query} maxLength={80} onChange={event => setQuery(event.target.value)} /></label>
          <button type="submit" className={styles.secondary} disabled={!query.trim()}>{t.searchDirector}</button></form></details> : null}
      </fieldset>
      {stock.length ? <div className={styles.results}><div className={styles.resultHead}><h3>{manualQuery ? t.manualMatches : t.matches}</h3>
        {manualQuery ? <button type="button" className={styles.secondary} disabled={blocked} onClick={() => { setManualQuery(""); clearSelection(); }}>{t.find}</button> : null}</div>
        {!validGive ? <p className={styles.empty}>{t.selectDuplicate}</p> : null}{searching ? <p className={styles.empty} role="status">{t.searching}</p> : null}
        {currentResult?.failed ? <div className={styles.retry}><p role="alert">{t.unavailable}</p><button type="button" className={styles.secondary} disabled={blocked} onClick={() => setAttempt(value => value + 1)}>{t.retry}</button></div> : null}
        {currentResult && !currentResult.failed ? currentResult.collectors.length ? <div className={styles.matches}>
          {currentResult.collectors.map(collector => <button type="button" key={collector.directorId} className={styles.match} disabled={blocked} aria-pressed={recipient === collector.directorId}
            onClick={() => chooseCollector(collector)}><strong>{collector.displayName}</strong>{collector.wantedOfferCards.length ? <span>{t.wants} <b>{describe(collector.wantedOfferCards)}</b></span> : null}
            <span>{t.duplicates} <b>{describe(collector.availableCards.slice(0, MATCH_PREVIEW_SIZE))}</b>{collector.availableCards.length > MATCH_PREVIEW_SIZE ? ` +${collector.availableCards.length - MATCH_PREVIEW_SIZE}` : null}</span></button>)}
          {!selected ? <p className={styles.empty}>{t.selectRecipient}</p> : null}</div>
          : <p className={styles.empty} role="status">{t.noMatches}</p> : null}
      </div> : null}
      {selected ? <fieldset className={`${styles.step} ${styles.requested}`} disabled={blocked || searching}><legend>{t.requested} <span>{receive.length}</span></legend>
        {selected.availableCards.some(catalogueLoading) ? <p role="status">{t.loadingCatalogue}</p> : null}
        {receiveStock.length ? picker(receiveStock, receive, next => { setReceive(next); setOfferError(""); })
          : selected.availableCards.every(card => catalogues[card.editionId]) ? <p className={styles.empty}>{t.emptyReceive}</p> : null}
        <div className={styles.summary}><dl>
          {tradeSide(t.givenTo, give.length, groupedGive.values())}
          {receive.length ? tradeSide(t.askingFor, receive.length, groupedReceive.values()) : null}
        </dl>
          <button type="button" className={styles.primary} disabled={!canSend || blocked} onClick={() => void sendOffer()}>{t.offer}</button>
          {offerError ? <p className={styles.actionError} role="alert">{offerError}</p> : null}<p>{canSend ? t.reserved : !receive.length ? t.missingRequest : t.updateOffer}</p></div>
      </fieldset> : null}
    </div> : <><div id={`${id}-inbox`} className={styles.mailbox} aria-busy={!workspaceReady && !workspaceError}>
      <section className={incomingCount > 0 ? styles.incomingSection : undefined}><h3>{t.incoming}{incomingCount > 0 ? <span className={styles.incomingBadge}>{incomingCount}</span> : null}</h3>
        {workspace.incomingOffers.length ? workspace.incomingOffers.map(offer => receipt(offer, false)) : workspaceReady ? <p className={styles.empty}>{t.noOffers}</p> : null}
      </section>
      {workspace.outgoingOffers.length > 0 ? <section><h3>{t.outgoing}<span>{workspace.outgoingOffers.length}</span></h3>
        {workspace.outgoingOffers.map(offer => receipt(offer, true))}
      </section> : null}
    </div>{workspace.history.length ? <details className={styles.history} onToggle={event => setHistoryOpen(event.currentTarget.open)}><summary>{t.history}</summary><ul>{workspace.history.map(offer => <li key={offer.id}>
      <span>{describe(offer.giveItems)} ⇄ {describe(offer.receiveItems)}</span><b>{t[offer.status]}</b></li>)}</ul></details> : null}</>}
  </section>;
}
