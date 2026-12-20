import { GALA_S6 } from "@/lib/game/season-six-gala";
import { GALA_S6_PRIZES, GALA_S6_PROFILES, GALA_S6_PROGRAM } from "@/lib/game/season-six-gala-program";
import { DashboardSeasonSixGala } from "./dashboard-season-six-gala";
import styles from "./season-six-gala-preview.module.css";

export function SeasonSixGalaPreview() {
  return (
    <div className={styles.preview}>
      <DashboardSeasonSixGala programHref="#programme" />
      <section id="programme" className={styles.program} aria-labelledby="gala-s6-program">
        <p className={styles.kicker}>Cyclo Stratège · Invitation de la saison {GALA_S6.sourceSeason}</p>
        <h1 id="gala-s6-program">Des chemins blancs aux Champs-Élysées</h1>
        <p className={styles.invitation}>
          Chers DS, sortez les smokings et gardez les chaussures à cales. Le 1<sup>er</sup> janvier,
          Gouille donne le départ de six courses sur Pro Cycling Manager 2026.
          Vos coureurs de S{GALA_S6.sourceSeason} étrenneront vos maillots de S{GALA_S6.jerseySeason}.
          On se retrouve à 18 h, heure de Paris, pour lever nos flûtes au premier vainqueur de l’année.
        </p>
        <div className={styles.rules}>
          <strong>Une seule division par DS</strong>
          <span>1 à 3 courses au choix</span>
          <span>{GALA_S6.minRiders} à {GALA_S6.maxRiders} coureurs par course</span>
          <a href="#lots">Voir les lots ↓</a>
        </div>
        {GALA_S6.categories.map((division) => (
          <section aria-label={division} className={styles.division} key={division}>
            <div className={styles.row}>
              <h2>{division}</h2>
              <p>{division === "Pro Tour" ? "Notes sans plafond" :
                `Maximum ${GALA_S6.continentalCap} dans chaque note primaire à l’inscription`}</p>
            </div>
            <div className={styles.grid}>
              {GALA_S6_PROGRAM[division].map((course) => {
                const route = GALA_S6_PROFILES[course.key];
                return (
                  <article className={styles.course} key={course.key}>
                    <div className={styles.tags}>
                      <strong>{course.terrain}</strong>
                      <span>{route.pcmStageNumber > 1 ? `${route.pcmStageNumber}ᵉ étape · ` : ""}{route.pcmEditionYear}</span>
                    </div>
                    <h3>{course.name}</h3>
                    <Elevation profile={route.points} name={course.name} relief={course.relief} />
                    <div className={styles.caption}>
                      <span>{route.pcmName}</span>
                      <b>{route.distanceKm.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km PCM</b>
                    </div>
                    <p>{course.hook}</p>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        <p className={styles.note}>
          Notes de base sans matériel. En Continental, le plafond concerne MON, VAL, PLA, CLM, PAV et SPR.
          Une progression après admission reste acquise. Le gala est hors circuit, sans effet sur la forme,
          le moral ou la fatigue et sans points UCI.
        </p>
      </section>
      <section className={styles.prizes} id="lots" aria-labelledby="gala-s6-prizes">
        <p className={styles.kicker}>Les lots proposés</p>
        <h2 id="gala-s6-prizes">La première tournée de 2027</h2>
        <div className={styles.gifts}>
          <div><h3>Au départ</h3><p>Un booster Cyclo-Stickers dès la première course disputée, une fois par DS.</p></div>
          <div><h3>En direct avec Gouille</h3><p>Un nœud papillon « Smoking 2027 » pour votre avatar et un booster, une fois par DS présent.</p></div>
          <div><h3>Le prix 20–27</h3><p>Sur les Champs-Élysées, les DS des coureurs classés 20ᵉ et 27ᵉ gagnent un booster surprise. Un seul par DS.</p></div>
        </div>
        <h3>Les dix premières équipes de chaque course</h3>
        <p>Les trois coureurs du podium gardent leur médaille. Pour les lots, on retient le premier coureur de chaque équipe dans l’ordre d’arrivée. Si un DS signe un triplé, les deux équipes suivantes touchent les lots des 2ᵉ et 3ᵉ places.</p>
        <dl>{GALA_S6_PRIZES.map(([place, prize]) => (
          <div key={place}><dt>{place}</dt><dd>{prize}</dd></div>
        ))}</dl>
      </section>
      <footer className={styles.note}>
        Aperçu avant ouverture · Clôture prévue le <time dateTime={GALA_S6.closesAt}>jeudi 31 décembre 2026 à 18 h</time> (Paris).
      </footer>
    </div>
  );
}

function Elevation({ profile, name, relief }: { profile: number[][]; name: string; relief: number }) {
  // Native PCM elevations have no metre scale. Preserve both peaks and valleys.
  const values = profile.map(([, y]) => y);
  const low = Math.min(...values);
  const range = Math.max(1, Math.max(...values) - low);
  const points = profile.map(([x, y]) =>
    `${(x * 400).toFixed(1)},${(102 - ((y - low) / range) * relief).toFixed(1)}`
  ).join(" ");
  return (
    <svg className={styles.chart} viewBox="0 0 400 110" preserveAspectRatio="none" role="img" aria-label={`Profil PCM 26 · ${name}`}>
      <path d="M0 25H400M0 54H400M0 83H400M100 0V110M200 0V110M300 0V110" fill="none" stroke="currentColor" opacity=".1" />
      <polygon points={`0,110 ${points} 400,110`} fill="currentColor" opacity=".14" />
      <polyline points={points} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
