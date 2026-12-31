import {
  claimDailyRewardAction,
} from "@/app/jeu/objectifs/actions";
import { DailyRewardRedemptionForm } from "@/components/game/daily-reward-redemption-form";
import { DailyRewardTableLink } from "@/components/game/daily-reward-table";
import { InventoryItemIllustration } from "@/components/game/inventory-item-illustration";
import { RefreshCycloStickersBoosterBadge } from "@/lib/game/cyclo-stickers-booster-sync";
import {
  DAILY_REWARD_CYCLE_LENGTH,
  getDailyRewardImportance,
  getNextDailyRewardCycleDay,
  groupDailyRewardInventoryItems,
  type DailyRewardInventoryItem,
  type DailyRewardOverview,
} from "@/lib/game/daily-rewards";

// Keep the full inventory and rider helpers out of the table's client bundle.
const cycleDays = Array.from({ length: DAILY_REWARD_CYCLE_LENGTH }, (_, index) => index + 1);
const levels = Array.from(new Set(cycleDays.map(getDailyRewardImportance)), level => ({
  level,
  days: cycleDays.filter(day => getDailyRewardImportance(day) === level),
}));

export function DailyRewardsPanel({
  overview,
}: {
  overview: DailyRewardOverview | null;
}) {
  if (!overview) {
    return (
      <section className="mt-8 rounded-[2rem] border border-dashed border-[#315B3E]/25 bg-white px-6 py-12 text-center">
        <h2 className="text-2xl font-black text-[#183F37]">
          La saison doit être active
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#60756E]">
          Les cadeaux quotidiens apparaîtront dès que votre équipe disposera
          d’une saison active.
        </p>
      </section>
    );
  }

  const displayedCycleDay = overview.availableToday
    ? overview.prospectiveStreakDay
    : overview.consecutiveDays;
  const claimedCycleDay = overview.claimedToday
    ? overview.consecutiveDays
    : Math.max(0, overview.prospectiveStreakDay - 1);
  const nextDay = overview.claimedToday
    ? getNextDailyRewardCycleDay(overview.consecutiveDays)
    : overview.prospectiveStreakDay;
  const nextLevel = overview.claimedToday ? getDailyRewardImportance(nextDay) : overview.importance;
  const groupedInventory = groupDailyRewardInventoryItems(
    overview.inventory.filter((item) => item.effectKind !== "equipment"),
  );

  return (
    <div className="mt-8 space-y-7">
      {overview.weeklyLogin?.boosterAwardedToday ? <RefreshCycloStickersBoosterBadge /> : null}
      <section className="overflow-hidden rounded-[2rem] border border-[#315B3E]/12 bg-white shadow-[0_20px_60px_rgba(19,60,46,0.11)]">
        <div className="grid gap-6 bg-[linear-gradient(135deg,#071A17,#0B302B_58%,#176951)] px-6 py-7 text-white sm:px-9 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#9BE0BC]">
              Fidélité · {overview.seasonName}
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
              Votre série quotidienne
            </h2>
            <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#C4D7CE]">
              Le cycle de 40 cadeaux continue d’une saison à l’autre. Chaque
              cadeau récupéré vous fait avancer, même après une ou plusieurs
              journées d’absence. Après le cadeau de niveau 10, un nouveau
              cycle démarre.
            </p>
            <DailyRewardTableLink levels={levels} nextDay={nextDay} />
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/15 bg-white/10 p-3 text-center">
            <Metric
              label="Cycle"
              value={`${displayedCycleDay}/${DAILY_REWARD_CYCLE_LENGTH}`}
            />
            <Metric
              label="Prochain"
              value={`Niv. ${nextLevel}`}
              accent
            />
            <Metric
              label="Saison"
              value={`${overview.claimedSeasonDays.length}/${overview.seasonLength}`}
            />
          </div>
        </div>

        <div className="p-5 sm:p-8">
          <div className="grid grid-cols-7 gap-2 sm:grid-cols-14 lg:grid-cols-28">
            {Array.from({ length: overview.seasonLength }, (_, index) => {
              const day = index + 1;
              const claimed = overview.claimedSeasonDays.includes(day);
              const current = day === overview.currentDayNumber;
              return (
                <div
                  key={day}
                  title={`J${day} · ${
                    claimed
                      ? "cadeau récupéré"
                      : current
                        ? "jour actuel"
                        : "jour de saison"
                  }`}
                  className={`relative flex aspect-square min-w-0 items-center justify-center rounded-lg border text-[10px] font-black sm:text-xs ${
                    claimed
                      ? "border-[#176951] bg-[#176951] text-white"
                      : current
                        ? "border-[#D6A600] bg-[#FFF4B8] text-[#6A5200] ring-2 ring-[#F2C94C]/30"
                        : "border-[#315B3E]/12 bg-[#F3F7F5] text-[#789087]"
                  }`}
                >
                  {claimed ? "✓" : day}
                </div>
              );
            })}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { day: 28, importance: 7 },
              { day: 32, importance: 8 },
              { day: 36, importance: 9 },
              { day: 40, importance: 10 },
            ].map((milestone) => {
              const reached = claimedCycleDay >= milestone.day;
              const next = nextDay === milestone.day;
              return (
                <div
                  key={milestone.day}
                  className={`rounded-xl border px-3 py-2 text-center ${
                    reached
                      ? "border-[#176951] bg-[#EAF5F3] text-[#176951]"
                      : next
                        ? "border-[#D6A600] bg-[#FFF9DB] text-[#715700]"
                        : "border-[#315B3E]/12 bg-[#F7FAF8] text-[#789087]"
                  }`}
                >
                  <p className="text-xs font-black">
                    Niv. {milestone.importance}
                  </p>
                  <p className="text-[10px] font-bold">
                    Cadeau {milestone.day}
                  </p>
                </div>
              );
            })}
          </div>

          {overview.availableToday ? (
            <div className="mt-7 rounded-[1.6rem] border border-[#D6A600]/28 bg-[#FFF9DB] p-5 sm:p-6">
              <div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#8A7000]">
                    J{overview.currentDayNumber} · cadeau{" "}
                    {overview.prospectiveStreakDay}/{DAILY_REWARD_CYCLE_LENGTH}
                  </p>
                  <h3 className="mt-1 text-2xl font-black text-[#403200]">
                    {overview.offers.length > 1
                      ? "Choisissez votre cadeau du jour"
                      : "Votre cadeau est prêt à être ouvert"}
                  </h3>
                </div>
              </div>

              <div
                className={`mt-5 grid gap-4 ${overview.offers.length > 1 ? "lg:grid-cols-3" : "max-w-2xl"}`}
              >
                {overview.offers.map((offer) => (
                  <form
                    key={offer.key}
                    action={claimDailyRewardAction}
                    className="flex min-h-full flex-col rounded-2xl border border-[#D6A600]/25 bg-white p-5 shadow-[0_10px_25px_rgba(100,75,0,0.08)]"
                  >
                    <input type="hidden" name="rewardKey" value={offer.key} />
                    <InventoryItemIllustration
                      name={offer.name}
                      iconKey={offer.iconKey}
                      effectKind={offer.effectKind}
                      compact
                    />
                    <p className="mt-4 text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
                      {getGiftCategoryLabel(offer.effectKind)}
                    </p>
                    <h4 className="mt-2 text-xl font-black text-[#183F37]">
                      {offer.name}
                    </h4>
                    <p className="mt-2 text-sm font-semibold leading-6 text-[#60756E]">
                      {offer.description}
                    </p>
                    <p className="mt-4 rounded-xl bg-[#EAF5F3] px-4 py-3 text-sm font-black text-[#176951]">
                      {offer.effectSummary}
                    </p>
                    <button
                      type="submit"
                      className="mt-auto min-h-11 rounded-xl bg-[#176951] px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:bg-[#0B302B]"
                    >
                      {overview.offers.length > 1
                        ? "Choisir ce cadeau"
                        : "Ouvrir le cadeau"}
                    </button>
                  </form>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-7 rounded-[1.6rem] border border-[#42B99A]/20 bg-[#EAF5F3] px-5 py-6 text-center">
              <p className="text-lg font-black text-[#176951]">
                ✓ Cadeau de J{overview.currentDayNumber} récupéré
              </p>
              <p className="mt-1 text-sm font-semibold text-[#60756E]">
                Revenez au prochain jour de saison pour récupérer le cadeau
                suivant de votre cycle.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-[2rem] border border-[#315B3E]/12 bg-white p-5 shadow-[0_18px_50px_rgba(19,60,46,0.09)] sm:p-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#278B70]">
              Réserve de cadeaux
            </p>
            <h2 className="mt-2 text-2xl font-black text-[#183F37] sm:text-3xl">
              Bonus à utiliser
            </h2>
          </div>
          <p className="max-w-2xl text-sm font-semibold leading-6 text-[#60756E] sm:text-right">
            Vous choisissez la cible adaptée : coureur, statistique, course,
            chantier ou membre du staff. Les objets restent disponibles d’une
            saison à l’autre jusqu’à leur utilisation.
          </p>
        </div>

        {groupedInventory.length > 0 ? (
          <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {groupedInventory.map((item) => (
              <InventoryRewardCard
                key={item.key}
                item={item}
                overview={overview}
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-[#315B3E]/20 bg-[#F7FAF8] px-6 py-10 text-center">
            <p className="font-black text-[#183F37]">La réserve est vide.</p>
            <p className="mt-1 text-sm font-semibold text-[#60756E]">
              Les bonus à utiliser plus tard apparaîtront ici. Le matériel est
              rangé directement dans l’inventaire de l’équipe.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function InventoryRewardCard({
  item,
  overview,
}: {
  item: DailyRewardInventoryItem;
  overview: DailyRewardOverview;
}) {
  return (
    <article className="flex min-h-full flex-col rounded-[1.6rem] border border-[#315B3E]/12 bg-[#FBFDFC] p-5">
      <InventoryItemIllustration
        name={item.name}
        iconKey={item.iconKey}
        effectKind={item.effectKind}
        compact
      />
      <div className="mt-4">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
          {getGiftCategoryLabel(item.effectKind)}
        </p>
        <div className="mt-1 flex items-start justify-between gap-3">
          <h3 className="text-xl font-black text-[#183F37]">{item.name}</h3>
          <span className="shrink-0 rounded-full bg-[#176951] px-3 py-1 text-xs font-black text-white">
            × {item.quantity}
          </span>
        </div>
      </div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#60756E]">
        {item.description}
      </p>
      <p className="mt-4 rounded-xl border border-[#42B99A]/18 bg-[#EAF5F3] px-4 py-3 text-sm font-black text-[#176951]">
        {item.effectSummary}
      </p>
      <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.12em] text-[#789087]">
        Conservé d’une saison à l’autre
      </p>

      <DailyRewardRedemptionForm
        item={item}
        riders={overview.riders}
        abilities={overview.abilities}
        eligibleRaces={overview.eligibleRaces}
        academyRiders={overview.academyRiders}
        countries={overview.countries}
        staffAcademyBuilt={overview.staffAcademyBuilt}
        constructionProjects={overview.constructionProjects}
        staffMembers={overview.staffMembers}
        scoutingSupervision={overview.scoutingSupervision}
        scoutingRevealActiveUntil={overview.scoutingRevealActiveUntil}
      />
    </article>
  );
}

function Metric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="min-w-20 rounded-xl bg-black/15 px-3 py-3">
      <p className="text-[9px] font-black uppercase tracking-[0.13em] text-[#BFD1C6]">
        {label}
      </p>
      <p
        className={`mt-1 text-xl font-black ${accent ? "text-[#F2C94C]" : "text-white"}`}
      >
        {value}
      </p>
    </div>
  );
}

function getGiftCategoryLabel(kind: DailyRewardInventoryItem["effectKind"]) {
  if (kind === "form_boost") return "Forme";
  if (kind === "morale_boost") return "Moral";
  if (kind === "rider_experience") return "Expérience";
  if (kind === "rating_boost") return "Statistique permanente";
  if (kind === "training_multiplier") return "Entraînement";
  if (kind === "scouting_boost") return "Scouting";
  if (kind === "equipment") return "Matériel";
  if (kind === "special_ability") return "Talent révélé";
  if (kind === "naturalization") return "Naturalisation";
  if (kind === "instant_youth_promotion") return "Promotion junior";
  if (kind === "custom_staff_recruitment") return "Recrutement staff";
  if (kind === "construction_time_reduction") return "Accélération chantier";
  if (kind === "equipment_rnd_time_reduction") return "Accélération R&D";
  if (kind === "staff_level_boost") return "Perfectionnement du staff";
  if (kind === "contract_release") return "Rupture de contrat";
  if (kind === "injury_care") return "Soin de blessure";
  if (kind === "scouting_visibility") return "Vision du scouting";
  return "Ticket d’or";
}
