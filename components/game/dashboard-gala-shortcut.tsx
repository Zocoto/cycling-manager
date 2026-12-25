import { getCurrentGala, type GalaEdition } from "@/lib/game/gala-calendar";
import { nextParisMidnight } from "@/lib/game/paris-day";
import { DashboardBannerLifetime } from "./dashboard-banner-lifetime";
import { DashboardSeasonSixGala } from "./dashboard-season-six-gala";
import styles from "./dashboard-season-six-gala.module.css";

export function GalaDashboardShortcut({ now }: { now: number }) {
  const gala = getCurrentGala(now);
  if (!gala) return null;
  const expiresAt = nextParisMidnight(gala.liveAt);
  if (!(now < expiresAt)) return null;
  const action = now < Date.parse(gala.closesAt) ? "open" : "closed";

  return (
    <DashboardBannerLifetime expiresAt={expiresAt}>
      <div className="mt-4">
        {gala.sourceSeason === 6
          ? <DashboardSeasonSixGala programHref={gala.route} action={action} />
          : <GalaBanner gala={gala} action={action} />}
      </div>
    </DashboardBannerLifetime>
  );
}

// New editions get a working tile even before they have bespoke artwork.
function GalaBanner({ gala, action }: { gala: GalaEdition; action: "open" | "closed" }) {
  const date = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
  });
  return (
    <section className={styles.banner} aria-labelledby="gala-title">
      <div className={styles.inside}>
        <div className={styles.heading}>
          <div className={styles.kicker}><i aria-hidden="true" /> Fin de saison {gala.sourceSeason}</div>
          <h2 id="gala-title">{gala.name}</h2>
        </div>
        <div className={styles.schedule}>
          <time dateTime={gala.liveAt}>{date.format(Date.parse(gala.liveAt))}</time>
        </div>
        <div className={styles.actions}>
          <a href={gala.route} className={styles.cta}>
            {action === "open" ? "Inscrire mon équipe" : "Voir les courses"}
            <span aria-hidden="true">→</span>
          </a>
          <p>{action === "closed" ? "Inscriptions closes" : "Fin des inscriptions"}
            <time dateTime={gala.closesAt}>{date.format(Date.parse(gala.closesAt))}</time>
          </p>
        </div>
      </div>
    </section>
  );
}
