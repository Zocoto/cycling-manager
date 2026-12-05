import Image from "next/image";
import Link from "next/link";

import results from "@/data/season-five-gala-results.json";
import { GALA_S5_COURSES, SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";
import { GALA_S5_REPLAY_URL } from "@/lib/game/season-five-gala-replay";

import { SeasonFiveGalaReplay } from "./season-five-gala-replay";
import styles from "./season-five-gala-results.module.css";
import gala from "./season-five-gala.module.css";

type ResultRow = {
  rank: number;
  riderId: string;
  riderName: string;
  teamId: string;
  teamName: string;
  gapSeconds: number;
  sameTime: boolean;
};

type CourseResult = { winnerTimeSeconds: number; rows: ResultRow[] };

const resultsByCourse: Readonly<Record<string, CourseResult | undefined>> = results;
const programs = [
  { id: "pro-tour", name: "Pro Tour" },
  { id: "continental", name: "Continental" },
] as const;

export function SeasonFiveGalaResults() {
  return (
    <main className={gala.page} data-gala-s5-page data-gala-s5-results>
      <div className={gala.shell}>
        <nav className={gala.topbar} aria-label="Navigation du gala">
          <span><Image src="/logo-cyclo-stratege.png" width={30} height={30} alt="" unoptimized />Cyclo Stratège</span>
          <Link href="/jeu/resultats" prefetch={false}>Retour aux résultats <span aria-hidden="true">↗</span></Link>
        </nav>

        <header className={styles.header}>
          <div>
            <p className={gala.eyebrow}>Résultats du gala</p>
            <h1>Le Gala des Lumières</h1>
            <p><time dateTime={SEASON_FIVE_GALA.liveStartsAt}>Vendredi 4 décembre 2026</time></p>
          </div>
          <div className={styles.actions}>
            <a className={gala.goldButton} href="#resultats-gala">Voir les classements <span aria-hidden="true">↓</span></a>
            <Link className={gala.textLink} href={`${SEASON_FIVE_GALA.route}?vue=programme`} prefetch={false}>Programme et startlists</Link>
          </div>
        </header>

        <section id="replay" className={gala.live} aria-labelledby="gala-replay-heading">
          <div className={gala.liveHost}>
            <Image src={SEASON_FIVE_GALA.hostAvatar} width={64} height={64} alt="" className={gala.hostAvatar} unoptimized />
            <div>
              <h2 id="gala-replay-heading">Le replay de Gouille</h2>
              <p>Les six épreuves du gala, commentées en direct par Gouille sur Pro Cycling Manager 26.</p>
            </div>
            <a className={gala.twitchLink} href={GALA_S5_REPLAY_URL} target="_blank" rel="noopener noreferrer">
              Regarder sur Twitch <span aria-hidden="true">↗</span>
            </a>
          </div>
          <SeasonFiveGalaReplay />
        </section>

        <section id="resultats-gala" className={gala.section} aria-labelledby="gala-classifications-heading">
          <div className={gala.sectionHeading}>
            <div><h2 id="gala-classifications-heading">Les classements du gala</h2></div>
            <p>Les 20 premiers de chaque épreuve selon les résultats PCM26.</p>
          </div>
          {programs.map((program) => (
            <section key={program.id} className={styles.program} aria-labelledby={`results-${program.id}`}>
              <h3 id={`results-${program.id}`}>{program.name}</h3>
              <div className={styles.courses}>
                {GALA_S5_COURSES.filter((course) => course.program === program.id).map((course) => {
                  const result = resultsByCourse[course.id];
                  const winner = result?.rows[0];
                  return (
                    <article key={course.id} className={styles.course} aria-labelledby={`result-${course.id}`}>
                      <header>
                        <p className={gala.eyebrow}>{course.profile}</p>
                        <h4 id={`result-${course.id}`}>{course.name}</h4>
                        {winner && <p className={styles.winner}>{winner.riderName} <span>· {winner.teamName}</span></p>}
                      </header>
                      {result ? (
                        <details className={styles.classification}>
                          <summary>Afficher le top 20 <span aria-hidden="true">⌄</span></summary>
                          <table className={styles.table}>
                            <caption className={gala.screenReader}>{course.name} · Top 20</caption>
                            <thead><tr><th scope="col">Pl.</th><th scope="col">Coureur · Équipe</th><th scope="col">Temps</th></tr></thead>
                            <tbody>
                              {result.rows.map((row) => (
                                <tr key={row.rank} data-gala-place={row.rank}>
                                  <th scope="row">{row.rank}</th>
                                  <td>
                                    <Link href={`/jeu/coureurs/${row.riderId}`} prefetch={false}>{row.riderName}</Link>
                                    <Link className={styles.team} href={`/jeu/equipes/${row.teamId}`} prefetch={false}>{row.teamName}</Link>
                                  </td>
                                  <td>{formatResultTime(row, result.winnerTimeSeconds)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </details>
                      ) : <p className={styles.pending}>Classement en cours de vérification.</p>}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </section>

        <footer className={gala.footer}>Cyclo Stratège · Le Gala des Lumières</footer>
      </div>
    </main>
  );
}

function formatResultTime(row: ResultRow, winnerSeconds: number) {
  if (row.rank > 1 && row.sameTime) return "m.t.";

  const seconds = row.rank === 1 ? winnerSeconds : row.gapSeconds;
  const prefix = row.rank === 1 ? "" : "+";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remaining = seconds % 60;
  if (hours > 0) return `${prefix}${hours}h${String(minutes).padStart(2, "0")}′${String(remaining).padStart(2, "0")}″`;
  if (minutes > 0) return `${prefix}${minutes}′${String(remaining).padStart(2, "0")}″`;
  return `${prefix}${remaining}″`;
}
