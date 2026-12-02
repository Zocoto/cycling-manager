import Image from "next/image";
import Link from "@/components/ui/app-link";
import { SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";
import styles from "./dashboard-season-five-gala.module.css";

export function DashboardSeasonFiveGala({ now }: { now: number }) {
  const isOpen = SEASON_FIVE_GALA.isRegistrationOpen
    && now < Date.parse(SEASON_FIVE_GALA.registrationClosesAt);

  return (
    <section aria-labelledby="dashboard-gala-s5-title" data-gala-s5-registration-feature className={styles.card}>
      <Link href={SEASON_FIVE_GALA.route} prefetch={false} showPendingIndicator={false} className={styles.program}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}>Le rendez-vous de fin de saison 5</span>
          <h2 id="dashboard-gala-s5-title">Le Gala des Lumières</h2>
          <p>Pro Tour ou Continental · Trois courses par programme</p>
          <p className={styles.liveDate}>Live · <time dateTime={SEASON_FIVE_GALA.liveStartsAt}>{SEASON_FIVE_GALA.dateLabel}</time></p>
        </div>
        <div className={styles.action}>
          <span className={styles.button}>{isOpen ? "Inscrire mon équipe" : "Voir le programme"}<span aria-hidden="true">↗</span></span>
          <div className={styles.deadline}><span>{isOpen ? "Les inscriptions sont ouvertes" : "Les inscriptions sont closes"}</span><strong><span>Clôture :</span> {SEASON_FIVE_GALA.registrationDeadlineLabel}</strong></div>
        </div>
      </Link>
      <a href={SEASON_FIVE_GALA.twitchUrl} target="_blank" rel="noopener noreferrer" className={styles.host}>
        <Image src={SEASON_FIVE_GALA.hostAvatar} width={72} height={72} unoptimized alt="Logo de la chaîne Twitch de Gouille" className={styles.hostAvatar} />
        <div className={styles.hostCopy}>
          <span className={styles.hostLabel}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 2L2 6V20H8V23L11 20H16L22 14V2H4ZM20 13L16 17H11L8 20V17H5V4H20V13ZM16 7H18V12H16V7ZM11 7H13V12H11V7Z" /></svg>Le live avec</span>
          <strong>Gouille</strong>
          <span className={styles.hostAction}>Ouvrir Twitch <span aria-hidden="true">↗</span></span>
        </div>
      </a>
    </section>
  );
}
