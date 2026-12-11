import type { CSSProperties } from "react";
import Link from "@/components/ui/app-link";
import { cycloStickersEditionHref, type CycloStickersLibraryEntry } from "@/lib/game/cyclo-stickers-library";
import { CycloStickersGamesArtwork } from "./cyclo-stickers-games-artwork";
import { CycloStickersSeasonFiveArtwork } from "./cyclo-stickers-season-five-artwork";
import styles from "./cyclo-stickers-library.module.css";

const inks = [
  ["#294E43", "#E9D6A5"], ["#294A40", "#D8E8AD"],
  ["#3D4451", "#E7D8BD"], ["#714A35", "#F0D9AB"],
] as const;

/** The shelf reads summaries, not every album's cards or a demonstration save. */
export function CycloStickersLibrary({ editions, ownerPreview = false }: {
  editions: readonly CycloStickersLibraryEntry[];
  ownerPreview?: boolean;
}) {
  const pasted = editions.reduce((sum, edition) => sum + edition.pastedCount, 0);
  const total = editions.reduce((sum, edition) => sum + edition.totalCards, 0);
  const ordered = [...editions].sort((left, right) => left.sourceSeason - right.sourceSeason || left.editionId.localeCompare(right.editionId));
  const showPreparation = ownerPreview && !editions.some(edition => edition.sourceSeason === 5);
  return <section className={styles.library} aria-labelledby="cyclo-stickers-library-title">
    <header className={styles.header}>
      <h2 id="cyclo-stickers-library-title">Bibliothèque</h2>
      {total > 0 ? <span className={styles.summary}>{pasted} / {total} vignettes collées</span> : null}
    </header>
    {ordered.length > 0 || showPreparation ? <div className={styles.shelving}>
      <ul className={styles.books}>
        {ordered.map(edition => <Book key={edition.editionId} edition={edition} />)}
        {showPreparation ? <li className={styles.bookSlot} data-source-season={5}>
          <Link className={`${styles.spine} ${styles.preparation}`} href="/jeu/album/preparation-s5" data-album-preparation-spine="s5">
            <SpineContents season={5} />
            <span className={styles.preparationLabel}>Maquette privée</span>
          </Link>
          <p className={styles.bookCaption}><strong>Souvenirs de S5</strong><span>Cartes à préparer à J28</span></p>
        </li> : null}
      </ul>
    </div> : <p className={styles.empty}>Aucun album publié n’est disponible pour le moment.</p>}
    {ownerPreview ? <p className={styles.privateArchive}><Link href="/jeu/album?saison=3">Prototype privé S3 ↗</Link></p> : null}
  </section>;
}
function Book({ edition }: { edition: CycloStickersLibraryEntry }) {
  const [background, ink] = inks[edition.sourceSeason % inks.length];
  const href = cycloStickersEditionHref(edition.editionId);
  return <li className={styles.bookSlot} data-library-edition={edition.editionId} data-source-season={edition.sourceSeason}>
    <Link className={styles.spine} href={href} prefetch={false} scroll style={{ "--spine": background, "--spine-ink": ink } as CSSProperties}
      aria-label={`Ouvrir l’album S${edition.sourceSeason} · ${edition.pastedCount} sur ${edition.totalCards} vignettes collées · ${edition.completionPercent} %`}>
      <SpineContents season={edition.sourceSeason} />
    </Link>
    <p className={styles.bookCaption} aria-hidden="true"><strong>{edition.completionPercent}<small>%</small></strong><span>{edition.pastedCount} / {edition.totalCards}</span></p>
  </li>;
}

function SpineContents({ season }: { season: number }) {
  return <>
    <span className={styles.spineTitle}>Cyclo-Stickers</span>
    <span className={styles.spineArt} aria-hidden="true">
      {season === 4 ? <CycloStickersGamesArtwork /> : season === 5 ? <CycloStickersSeasonFiveArtwork /> : <span className={styles.genericWheel} />}
    </span>
    <span className={styles.editionStamp}>SAISON <strong>{season}</strong></span>
  </>;
}
