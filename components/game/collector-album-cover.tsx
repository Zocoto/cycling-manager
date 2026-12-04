import { VintageCyclingArtwork } from "./collector-album-artwork";
import book from "./collector-album-book.module.css";
import { CycloStickersGamesArtwork } from "./cyclo-stickers-games-artwork";
import games from "./cyclo-stickers-games.module.css";
import { CycloStickersSeasonFiveArtwork } from "./cyclo-stickers-season-five-artwork";
import fifth from "./cyclo-stickers-season-five-artwork.module.css";

type AlbumCoverProps = {
  season: number;
  count: number;
  total: number;
  resumeLabel?: string;
  ready?: boolean;
  onOpen?: () => void;
  onStart?: () => void;
  decorative?: boolean;
  gamesEdition?: boolean;
  ownerName?: string;
  privatePreview?: boolean;
};

/** The same printed front is used for the closed book and its opening leaf. */
export function CollectorAlbumCover({ season, count, total, resumeLabel, ready = true, onOpen, onStart, decorative = false, gamesEdition = false, ownerName = "Abbaye du Lion", privatePreview = true }: AlbumCoverProps) {
  const seasonFive = season === 5 && !gamesEdition;
  return <div className={book.closedBook} data-album-cover="" aria-hidden={decorative || undefined}>
    <div className={`${book.spine} ${gamesEdition ? games.gamesSpine : seasonFive ? fifth.spine : ""}`} aria-hidden="true">CYCLO-STICKERS · SAISON {season}</div>
    <div className={`${book.coverFace} ${gamesEdition ? games.gamesCover : seasonFive ? fifth.cover : ""}`}>
      {!decorative ? <button type="button" className={book.coverHit} disabled={!ready} onClick={onOpen} aria-label="Ouvrir la couverture de l’album" /> : null}
      <p className={book.publisher}>LA CYCLOGAZETTE · ÉDITIONS DU VÉLO</p>
      <p className={book.coverCollection}>{total} VIGNETTES · UNE SAISON À COLLECTIONNER</p>
      <h2 aria-label="Album de Cyclo-Stickers"><span>Album de</span>Cyclo-<br/>Stickers</h2>
      {gamesEdition ? <p className={games.gamesCoverTheme}>HALLOWEEN · JEUX QUADRIENNAUX</p> : null}
      {seasonFive ? <p className={fifth.coverTheme}>CYCL’O QUIZZ · LE TRIPLÉ CUMBRE</p> : null}
      <div className={book.coverPicture}>{seasonFive ? <CycloStickersSeasonFiveArtwork className={`${book.coverArt} ${fifth.art}`} /> : gamesEdition?<CycloStickersGamesArtwork className={`${book.coverArt} ${games.gamesArt}`}/>:<VintageCyclingArtwork className={book.coverArt} />}<div className={`${book.edition} ${gamesEdition ? games.gamesEdition : seasonFive ? fifth.edition : ""}`}><span>ÉDITION</span><strong>S{season}</strong></div></div>
      <p className={book.coverPoem}>{seasonFive ? <>Des sommets dans les jambes.<br />Des réponses dans la tête.</> : gamesEdition ? <>Une saison de légendes.<br />Une flamme dans la nuit.</> : <>Les champions passent.<br />Les souvenirs restent.</>}</p>
      <div className={book.owner}><span>{privatePreview ? "EXEMPLAIRE PRIVÉ" : "EXEMPLAIRE DE"}</span><strong>{ownerName}</strong></div>
      {!decorative ? <div className={`${book.coverActions} ${gamesEdition ? games.gamesCoverActions : seasonFive ? fifth.coverActions : ""}`}>
        <button type="button" className={book.openButton} disabled={!ready} onClick={onOpen}>{resumeLabel ? "Reprendre mon album" : "Ouvrir mon album"}<span aria-hidden="true">↗</span></button>
        {resumeLabel ? <><p>Marque-page · {resumeLabel}</p><button type="button" className={book.startButton} disabled={!ready} onClick={onStart}>Revenir à la première page</button></> : <p>Ouvre la couverture. Retrouve le peloton.</p>}
      </div> : null}
      <div className={book.coverFoot}><span>SAISON {season}</span><strong>{count} / {total} vignettes</strong><span>CYCLO STRATÈGE</span></div>
    </div>
  </div>;
}
