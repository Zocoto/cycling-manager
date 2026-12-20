import Image from "next/image";
import { SEASON_SIX_GALA as GALA_S6, getSeasonSixGalaInvitation } from "@/lib/game/season-six-gala";
import styles from "./dashboard-season-six-gala.module.css";

export function GalaDashboardShortcut({ now }: { now: number }) {
  const state = getSeasonSixGalaInvitation(now);
  if (!state) return null;
  return <div className="mt-4"><DashboardSeasonSixGala programHref={GALA_S6.route} action={state} /></div>;
}

export function DashboardSeasonSixGala({ programHref, action = "preview" }: {
  programHref: string;
  action?: "preview" | "open" | "registered" | "closed" | "program";
}) {
  return (
    <section className={styles.banner} aria-labelledby="gala-s6-title">
      <div className={styles.inside}>
        <Image src="/images/gala/gala-s6-reveillon.webp" unoptimized alt="" width={1200} height={480} loading="eager"
          className={styles.art} draggable={false} />
        <div className={styles.heading}>
          <div className={styles.kicker}><i aria-hidden="true" /> Fin de saison {GALA_S6.sourceSeason}</div>
          <h2 id="gala-s6-title">Le Gala du Nouvel An <em>2027</em></h2>
        </div>
        <div className={styles.schedule}>
          <time dateTime={GALA_S6.liveAt}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
            Vendredi 1er janvier à 18 h
          </time>
          <a className={styles.twitch} href={GALA_S6.twitchUrl} target="_blank" rel="noopener noreferrer"
            aria-label="Voir le direct de Gouille sur Twitch">
            <Image className={styles.hostLogo} src={GALA_S6.hostAvatar} alt=""
              unoptimized width={36} height={36} loading="eager" />
            Gouille <span>sur Twitch</span> ↗
          </a>
        </div>
        <p className={styles.sub}>Pro Tour ou Continental <b>·</b> 6 courses sur PCM 26</p>
        <div className={styles.actions}>
          <a href={programHref} className={styles.cta}>
            {action === "open" ? "Inscrire mon équipe" : action === "registered" ? "Mon inscription" : "Voir les courses"}
            <span aria-hidden="true">→</span>
          </a>
          <p>{action === "closed" ? "Inscriptions closes" : "Fin des inscriptions"}
            <time dateTime={GALA_S6.closesAt}>31 décembre à 18 h</time>
          </p>
        </div>
      </div>
    </section>
  );
}
