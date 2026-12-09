"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/i18n/locale-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ALBUM_ACHIEVEMENTS, getAlbumAchievementProgress, type AlbumPilotAction, type CollectorAlbumSnapshot } from "@/lib/game/collector-album";
import { getAlbumCardsReadyToPaste } from "@/lib/game/collector-album-paste";
import { notifyCycloStickersBoostersChanged, notifyCycloStickersInventoryChanged, notifyCycloStickersTradesChanged } from "@/lib/game/cyclo-stickers-booster-sync";
import { getCycloStickersLeaderboard, type StickerAlbumLeaderboard } from "@/lib/game/cyclo-stickers-leaderboard";
import { cycloStickersWorkspaceHref } from "@/lib/game/cyclo-stickers-library";
import { getCycloStickersActionRpc, getCycloStickersOpenRpc, toCycloStickersAlbumView } from "@/lib/game/cyclo-stickers-persistent-view";
import type { CycloStickersMutation, CycloStickersPersistentState, CycloStickersTradeWorkspace } from "@/lib/game/cyclo-stickers-persistence";
import { getCycloStickersConversionAttempt, parseCycloStickersConversionReceipt, type CycloStickersConversionAttempt } from "@/lib/game/cyclo-stickers-conversion";
import { isCycloStickersTradeWorkspace } from "@/lib/game/cyclo-stickers-cross-trades";
import type { WeeklyLoginBoosterProgress } from "@/lib/game/weekly-login-boosters";
import { CollectorAlbum, type CollectorAlbumTab } from "./collector-album";
import { CollectorCardFace } from "./collector-card-face";
import { AlbumBoosterArtwork } from "./collector-album-artwork";
import { WeeklyLoginBoostersPanel } from "./weekly-login-boosters-panel";
import { CycloStickersTrades } from "./cyclo-stickers-trades";
import { CycloStickersConverter } from "./cyclo-stickers-converter";
import { useCycloStickersPendingIncomingCount } from "./game-header-indicators-provider";
import styles from "./collector-album-retro.module.css";
import collection from "./cyclo-stickers-collection.module.css";

type Mutation = CycloStickersMutation;
const BOOSTER_SOURCE_LABELS = { login: "Connexion", referral: "Parrainage", edition: "Événement" };
const BOOSTER_ACQUISITION_LABELS = new Map([
  ["gazette", "Cadeau Cyclogazette"],
  ["gala_presenter", "Cadeau de l’animateur du gala"],
  ["global_chat_quiz", "Quizz’o Stratège"],
]);

function notifyOtherTradeInventories(tradeState: CycloStickersTradeWorkspace, currentEdition: string) {
  const counts = new Map(tradeState.editions.filter(edition => edition.editionId !== currentEdition).map(edition => [
    edition.editionId, { readyToPasteCount: 0, tradableDuplicateCount: 0 },
  ]));
  for (const card of tradeState.owned) {
    const edition = counts.get(card.editionId);
    if (!edition) continue;
    if (!card.pasted && card.quantity > card.reserved) edition.readyToPasteCount += 1;
    edition.tradableDuplicateCount += Math.max(0, card.quantity - 1 - card.reserved);
  }
  for (const [editionId, inventory] of counts) notifyCycloStickersInventoryChanged({ editionId, ...inventory });
}

/** Only RPC responses can replace the collection. Browser demonstration saves are never read. */
export function CycloStickersPersistentAlbum({
  snapshot,
  authUserId,
  initialState,
  initialLeaderboard = null,
  initialTab = "album",
  initialTradeView,
  initialPasteOpen = false,
  initialPendingIncomingCount,
  loginBoosterProgress = null,
  workspace,
}: {
  snapshot: CollectorAlbumSnapshot;
  authUserId: string;
  initialState: CycloStickersPersistentState;
  initialLeaderboard?: StickerAlbumLeaderboard | null;
  initialTab?: CollectorAlbumTab;
  initialTradeView?: "compose" | "inbox";
  initialPasteOpen?: boolean;
  initialPendingIncomingCount?: number;
  loginBoosterProgress?: WeeklyLoginBoosterProgress | null;
  workspace?: { otherBoosterCount: number; initialTarget?: number; initialOffer?: number; initialCard?: number };
}) {
  const router = useRouter();
  const managed = Boolean(workspace);
  const otherBoosterCount = workspace?.otherBoosterCount ?? 0;
  const [state, setState] = useState(initialState);
  const [leaderboard, setLeaderboard] = useState(initialLeaderboard);
  const [busy, setBusy] = useState(false);
  const [pendingAchievementId, setPendingAchievementId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [incomingCount, setIncomingCount] = useState(initialPendingIncomingCount ?? initialState.incomingOffers.length);
  const pendingIncomingCount = useCycloStickersPendingIncomingCount(incomingCount);
  const locked = useRef(false);
  const refreshingLeaderboard = useRef(false);
  const conversionAttempt = useRef<CycloStickersConversionAttempt | null>(null);

  useEffect(() => {
    if (loginBoosterProgress?.boosterAwardedToday) {
      notifyCycloStickersBoostersChanged(initialState.boosterCount + otherBoosterCount > 0);
    }
  }, [initialState.boosterCount, loginBoosterProgress?.boosterAwardedToday, otherBoosterCount]);

  useEffect(() => {
    if (initialPendingIncomingCount !== undefined) notifyCycloStickersTradesChanged(initialPendingIncomingCount);
  }, [initialPendingIncomingCount, snapshot.edition]);

  const refreshLeaderboard = async () => {
    if (refreshingLeaderboard.current) return;
    refreshingLeaderboard.current = true;
    try {
      const next = await getCycloStickersLeaderboard(createSupabaseBrowserClient(), snapshot.edition);
      if (next) setLeaderboard(next);
    } finally {
      refreshingLeaderboard.current = false;
    }
  };
  const mutate: Mutation = async (name, args, message, onError, onTradeState, onConversion) => {
    if (locked.current) return null;
    locked.current = true; setBusy(true); setNotice("");
    setPendingAchievementId(name === "claim_current_cyclo_stickers_achievement" && typeof args.p_achievement_id === "string" ? args.p_achievement_id : null);
    try {
      const client = createSupabaseBrowserClient();
      const before = await client.auth.getSession();
      if (before.error || before.data.session?.user.id !== authUserId) throw new Error("Votre session a changé. Rechargez la page avant de continuer.");
      const result = await client.rpc(name, args);
      const after = await client.auth.getSession();
      if (after.error || after.data.session?.user.id !== authUserId) throw new Error("Votre session a changé. Rechargez la page avant de continuer.");
      if (result.error) throw new Error(result.error.message);
      const next = result.data?.state as CycloStickersPersistentState | undefined;
      if (!next || next.edition.id !== state.edition.id || next.directorId !== state.directorId) throw new Error("La réponse du serveur ne correspond pas à ta collection.");
      const conversion = name === "convert_current_cyclo_stickers_cards"
        ? parseCycloStickersConversionReceipt(result.data?.conversion, args, snapshot.cards) : null;
      const tradeState = result.data?.tradeState;
      const crossSeasonTrade = name === "propose_cyclo_stickers_cross_season_trade" || name === "respond_cyclo_stickers_cross_season_trade";
      if (crossSeasonTrade && !isCycloStickersTradeWorkspace(tradeState, state.directorId)) throw new Error("La réponse du serveur ne correspond pas à tes échanges.");
      if (crossSeasonTrade) {
        const received = tradeState.incomingOffers.length;
        setIncomingCount(received);
        notifyCycloStickersTradesChanged(received);
        if (workspace) notifyOtherTradeInventories(tradeState, next.edition.id);
        onTradeState?.(tradeState, { status: result.data.status });
      }
      setState(next);
      if (conversion) onConversion?.(conversion);
      setNotice(typeof message === "function" ? message(next) : message);
      if (name === "respond_current_cyclo_stickers_trade" && args.p_response !== "cancel") {
        notifyCycloStickersTradesChanged();
      }
      return next;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "L’action n’a pas pu être confirmée. Recharge la page pour retrouver ta collection.";
      if (onError) onError(reason);
      else setNotice(reason);
      return null;
    } finally { locked.current = false; setBusy(false); setPendingAchievementId(null); }
  };
  const send = (action: AlbumPilotAction) => {
    try {
      const rpc = getCycloStickersActionRpc(state.edition.id, action);
      void mutate(rpc.rpcName, rpc.args, action.type === "paste" ? "Vignette collée dans ton album." : "Récompense enregistrée dans ton compte.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Action indisponible."); }
  };
  const view = toCycloStickersAlbumView(state);
  const achievements = state.edition.achievements.flatMap(config => {
    const definition = ALBUM_ACHIEVEMENTS.find(row => row.id === config.id);
    if (!definition) return [];
    const achievement = {
      ...definition,
      name: config.name,
      target: config.target ?? definition.target,
      cash: config.cash,
      xp: config.xp,
      reputation: config.reputation,
      trophy: config.trophy,
    };
    const progress = getAlbumAchievementProgress(achievement, view, snapshot.cards);
    const claimed = state.claimedAchievements.includes(achievement.id);
    return [{ achievement, progress, claimed, ready: !claimed && progress.value >= progress.target }];
  }).sort((left, right) => Number(right.ready) - Number(left.ready));

  const achievementReadyCount = achievements.filter(objective => objective.ready).length;
  const readyToPasteCount = managed ? getAlbumCardsReadyToPaste(view, snapshot.cards).length : 0;
  const tradableDuplicateCount = managed
    ? state.owned.reduce((sum, card) => sum + Math.max(0, card.quantity - 1 - card.reserved), 0)
    : 0;
  const { boosterCount, edition: { id: editionId } } = state;
  useEffect(() => {
    if (!managed) return;
    notifyCycloStickersInventoryChanged({
      editionId,
      unopenedBoosterCount: boosterCount,
      readyToPasteCount,
      tradableDuplicateCount,
      achievementReadyCount,
    });
  }, [managed, editionId, boosterCount, readyToPasteCount, tradableDuplicateCount, achievementReadyCount]);

  return <CollectorAlbum snapshot={snapshot} storageOwnerId={state.directorId} initialTab={initialTab} initialPasteOpen={initialPasteOpen} workspace={workspace ? {
    initialCard: workspace.initialCard,
    initialTarget: workspace.initialTarget,
    initialOffer: workspace.initialOffer,
    onNavigate: (tab, intent) => router.push(cycloStickersWorkspaceHref(tab, state.edition.id, intent)),
  } : undefined} runtime={{
    state: view, ready: !busy, ownerName: state.owner.displayName,
    boosterCount: state.boosterCount, pendingIncomingCount,
    achievementReadyCount,
    notice, onAction: send,
    leaderboard, onViewLeaderboard: () => void refreshLeaderboard(),
    boosters: <PersistentBoosters snapshot={snapshot} state={state} busy={busy} mutate={mutate} loginBoosterProgress={loginBoosterProgress}
      otherBoosterCount={otherBoosterCount} onPaste={card => send({ type: "paste", card })} />,
    duplicates: onOffer => <PersistentDuplicates snapshot={snapshot} owned={state.owned} busy={busy} onOffer={onOffer} />,
    converter: <CycloStickersConverter snapshot={snapshot} state={state} busy={busy} mutate={mutate}
      requests={{ get: intent => (conversionAttempt.current = getCycloStickersConversionAttempt(conversionAttempt.current, intent)),
        clear: () => { conversionAttempt.current = null; } }}
      onPaste={card => send({ type: "paste", card })} />,
    achievements: (
      <section className={styles.achievementDesk}>
        <header className={styles.sectionHeading}>
          <p>LE LIVRE D’OR</p>
          <h2>Les souvenirs de ta collection.</h2>
          <span>Chaque récompense est attribuée une seule fois pour cette édition.</span>
        </header>
        <div className={styles.achievementGrid}>
          {achievements.map(({ achievement, progress, claimed, ready }) => (
            <article className={`${styles.achievement}${ready ? ` ${styles.achievementPending}` : claimed ? ` ${styles.claimed}` : ""}`} key={achievement.id}>
              {ready ? <span className={styles.claimStatus}>À récupérer</span> : null}
              <h3>{achievement.name}</h3>
              <p>{achievement.description}</p>
              <progress aria-label={achievement.name} value={Math.min(progress.value, progress.target)} max={progress.target} />
              <p>{Math.min(progress.value, progress.target)} / {progress.target}</p>
              <div className={styles.rewardLine}>
                <strong>{achievement.cash.toLocaleString("fr-FR")} €</strong>
                <span>{achievement.xp} XP · {achievement.reputation} réputation</span>
                {achievement.trophy ? <span>Trophée{" · S"}{state.edition.sourceSeason}</span> : null}
              </div>
              <button type="button" aria-busy={pendingAchievementId === achievement.id} disabled={busy || !ready} onClick={() => send({ type: "claim-achievement", id: achievement.id })}>
                {pendingAchievementId === achievement.id ? "Attribution…" : claimed ? "Récompense reçue" : ready ? "Récupérer la récompense" : "À compléter"}
              </button>
            </article>
          ))}
        </div>
      </section>
    ),
    trades: (requestedCard, wanted, offeredCard, onViewBoosters, inboxRequest) => <CycloStickersTrades
      key={`${requestedCard ?? ""}:${offeredCard ?? ""}:${inboxRequest}`}
      snapshot={snapshot}
      state={state}
      busy={busy}
      mutate={mutate}
      initialTarget={requestedCard}
      initialOffer={offeredCard}
      initialView={requestedCard || offeredCard
        ? "compose"
        : inboxRequest > 0 && pendingIncomingCount > 0
          ? "inbox"
          : initialTradeView ?? (pendingIncomingCount > 0 ? "inbox" : "compose")}
      initialPendingIncomingCount={pendingIncomingCount}
      wanted={wanted}
      onViewBoosters={onViewBoosters}
      onWorkspaceChange={workspace => setIncomingCount(workspace.incomingOffers.length)}
    />,
  }} />;
}
function PersistentBoosters({ snapshot, state, busy, mutate, loginBoosterProgress, otherBoosterCount, onPaste }: {
  snapshot: CollectorAlbumSnapshot;
  state: CycloStickersPersistentState;
  busy: boolean;
  mutate: Mutation;
  loginBoosterProgress: WeeklyLoginBoosterProgress | null;
  otherBoosterCount: number;
  onPaste: (number: number) => void;
}) {
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  const reveal = useRef<HTMLElement>(null);
  const closed = state.boosters
    .filter(pack => !pack.openedAt)
    .sort((left, right) => Number(right.acquisitionSource === "gazette") - Number(left.acquisitionSource === "gazette"));
  const latest = state.openedPacks.find(pack => `${pack.inventorySource}:${pack.id}` === openedKey) ?? state.openedPacks[0];

  useEffect(() => {
    if (!openedKey || !reveal.current) return;
    reveal.current.focus({ preventScroll: true });
    reveal.current.scrollIntoView({ block: "start", behavior: "auto" });
  }, [openedKey]);

  const openPack = async (pack: CycloStickersPersistentState["boosters"][number]) => {
    const rpc = getCycloStickersOpenRpc(state.edition.id, pack.inventorySource, pack.id);
    const next = await mutate(rpc.rpcName, rpc.args, "Sachet ouvert : deux vignettes ont rejoint ta collection.");
    if (next) {
      setOpenedKey(`${pack.inventorySource}:${pack.id}`);
      notifyCycloStickersBoostersChanged(next.boosterCount + otherBoosterCount > 0);
    }
  };

  return <section className={styles.boosterDesk} aria-label="Les sachets de cartes">
    <header className={styles.sectionHeading}><p>LES SACHETS · COLLECTION S{state.edition.sourceSeason}</p><h2>Deux vignettes à découvrir.</h2><span>Chaque sachet conserve son édition. Les doublons sont possibles.</span></header>
    {loginBoosterProgress ? <WeeklyLoginBoostersPanel progress={loginBoosterProgress} /> : null}
    <div className={styles.packShelf}>{closed.length ? closed.map((pack, index) => <div className={styles.packOffer} key={`${pack.inventorySource}:${pack.id}`}>
      <button type="button" className={styles.openPackButton} disabled={busy} aria-label={`Ouvrir le sachet ${index + 1}`} onClick={() => void openPack(pack)}><AlbumBoosterArtwork sourceSeason={snapshot.presentationSeason ?? snapshot.sourceSeason} gamesEdition={snapshot.gamesEdition} additionalRiders={snapshot.cards.filter(card=>!card.kind&&card.number>69).length} /><span>Ouvrir ce sachet ↗</span></button>
      <p>{BOOSTER_ACQUISITION_LABELS.get(pack.acquisitionSource ?? "") ?? BOOSTER_SOURCE_LABELS[pack.inventorySource]} · 2 vignettes</p>
    </div>) : <p>Aucun sachet fermé dans cette édition.</p>}</div>
    {latest && (
      <section ref={reveal} tabIndex={-1} className={`${styles.reveal} ${collection.reveal}`} aria-label="Dernier sachet ouvert">
        <h3>Les deux vignettes de ton dernier sachet</h3>
        <div className={collection.revealedCards}>
          {latest.cards.map((number, index) => {
            const card = snapshot.cards.find(row => row.number === number);
            if (!card) return null;
            const owned = state.owned.find(row => row.cardNumber === number);
            const secondCopy = latest.cards.indexOf(number) < index;
            const canPaste = owned && !owned.pasted && owned.quantity > owned.reserved && !secondCopy;
            return (
              <div className={collection.revealedCard} key={`${number}-${index}`}>
                <CollectorCardFace card={card} season={snapshot.sourceSeason} />
                {canPaste ? (
                  <button
                    type="button"
                    className={collection.paste}
                    aria-label={`Coller ${card.name} dans mon album`}
                    disabled={busy}
                    onClick={() => onPaste(number)}
                  >
                    Coller dans mon album
                  </button>
                ) : (
                  <p className={collection.cardStatus}>
                    {secondCopy
                      ? "Double dans ce sachet"
                      : owned?.pasted
                        ? "Collée dans l’album"
                        : "Vignette indisponible pour le collage"}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    )}
    <details className={styles.odds}><summary>Les chances de cette édition</summary><dl>{Object.entries(state.edition.odds).map(([rarity, odds]) => <div key={rarity}><dt>{rarity === "bronze" ? "Bronze" : rarity === "silver" ? "Argent" : rarity === "gold" ? "Or" : "Vignettes spéciales"}</dt><dd>{odds} %</dd></div>)}</dl></details>
  </section>;
}

function PersistentDuplicates({ snapshot, owned, busy, onOffer }: {
  snapshot: CollectorAlbumSnapshot;
  owned: CycloStickersPersistentState["owned"];
  busy: boolean;
  onOffer: (number: number) => void;
}) {
  const { locale } = useLocale();
  const byNumber = new Map(owned.map(row => [row.cardNumber, row]));
  const doubles = snapshot.cards.flatMap(card => {
    const row = byNumber.get(card.number);
    if (!row || row.quantity < 2) return [];
    const count = row.quantity - 1;
    const reserved = Math.min(row.reserved, count);
    return [{ card, available: count - reserved, reserved }];
  });

  return (
    <section className={styles.achievementDesk} aria-label="Inventaire des doubles">
      <header className={styles.sectionHeading}>
        <h2>Inventaire des doubles</h2>
        <span>{locale === "en" ? "Choose a spare to see matching trades." : "Choisis un double pour voir les échanges possibles."}</span>
      </header>
      {doubles.length ? (
        <ul className={collection.doubles}>
          {doubles.map(({ card, available, reserved }) => (
            <li className={collection.doubleRow} key={card.number}>
              <span className={collection.stickerNumber}>N° {String(card.number).padStart(2, "0")}</span>
              <strong className={collection.stickerName}>{card.name}</strong>
              <span className={collection.quantities}>
                <span><b>{available}</b> en stock</span>
                {reserved > 0 && <span><b>{reserved}</b> en réservation</span>}
              </span>
              <button
                type="button"
                className={collection.tradeDuplicate}
                disabled={busy || available === 0}
                onClick={() => onOffer(card.number)}
              >
                {locale === "en" ? "Trade this spare" : "Échanger ce double"}
                <span aria-hidden="true">→</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={collection.empty}>Tu n’as pas encore de vignette en double.</p>
      )}
    </section>
  );
}
