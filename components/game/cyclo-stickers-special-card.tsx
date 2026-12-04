import Image from "next/image";
import { RiderAvatar } from "./rider-avatar";
import { CARD_RARITY_LABELS, getCollectorCardRarity, type CollectorCard } from "@/lib/game/collector-album";
import { HalloweenHeadlessRider } from "@/components/halloween/halloween-night-ride";
import { CycloStickersQuizHostArtwork } from "./cyclo-stickers-quiz-host-artwork";
import { CycloStickersSeasonFiveArtwork } from "./cyclo-stickers-season-five-artwork";
import styles from "./cyclo-stickers-games.module.css";
import fifth from "./cyclo-stickers-season-five-artwork.module.css";
import format from "./collector-card-format.module.css";

export function CycloStickersSpecialCard({card,season}:{card:CollectorCard;season:number}) {
  const legend=card.kind==="legend";
  const epic=card.kind==="games"||legend;
  const quiz = legend && card.id === "intro:legend:cyclo-quizz-s5";
  const cumbre = legend && card.id === "intro:legend:cumbre-s5";
  const headless = legend && !quiz && !cumbre;
  return <article data-album-card className={`${styles.sticker} ${format.card} ${epic?styles.holographic:""} ${headless?styles.headlessSticker:""}`} data-intro-sticker={card.number} data-sticker-kind={card.kind} data-card-finish={epic?"epic":undefined} aria-label={`${card.stickerTitle} · ${card.name}${epic?" · Carte EPIC":""}`}>
    <header><span>CS / {card.number}</span><span className={epic?styles.epicLabel:undefined}>{epic?<>✦ EPIC</>:CARD_RARITY_LABELS[getCollectorCardRarity(card)]}</span></header>
    <div className={`${styles.specialPortrait} ${quiz || cumbre ? fifth.memory : ""}`}>
      {quiz ? <svg viewBox="0 0 170 150" className={fifth.memoryArtwork} aria-hidden="true">
        <circle cx="84" cy="79" r="60" fill="#A98449" opacity=".45" />
        <circle cx="84" cy="79" r="55" fill="none" stroke="#DFC485" strokeWidth="1" strokeDasharray="2 4" />
        <g transform="translate(24 -5)"><CycloStickersQuizHostArtwork /></g>
      </svg> : cumbre ? <CycloStickersSeasonFiveArtwork cumbreCard className={fifth.memoryArtwork} /> : headless ? <HalloweenHeadlessRider/> : card.kind==="team" ? <>{card.jersey.imagePath?<Image src={card.jersey.imagePath} width={180} height={180} sizes="180px" alt={`Maillot de ${card.name}, saison ${season}`} className={styles.teamJersey}/>:null}<span className={styles.teamWatermark}>TOP<br/>05</span></> : <RiderAvatar profileKey={card.avatarProfileKey} seed={card.avatarSeed} riderId={card.id} age={card.age} jersey={card.jersey} presentation="jersey" className={styles.championAvatar} label={card.specimen?"Spécimen avec le maillot distinctif":`Portrait de ${card.name} avec son maillot distinctif`}/>}
      {epic?<span className={styles.epicCrest} aria-hidden="true">✦</span>:null}
      {card.kind==="games"?<span className={styles.prismSeal} aria-hidden="true">✦<small>ÉPREUVE<br/>EN LIGNE</small></span>:null}
    </div>
    <div className={styles.specialIdentity}><p className={styles.specialTitle}>{card.stickerTitle}</p><h3>{card.name}</h3>{headless ? <p>Halloween · Saison 4</p> : quiz ? <p>Le rendez-vous du chat</p> : cumbre ? <p>3 Grands Tours · 3 victoires</p> : null}</div>
    {card.kind!=="team"&&!legend&&!card.specimen?<dl className={styles.championStats}>{([["mountain","MO"],["hills","VAL"],["flat","PLA"],["timeTrial","CLM"],["cobbles","PAV"],["sprint","SPR"]] as const).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{card.ratings[key]}</dd></div>)}</dl>:null}
    <footer>{legend ? `Souvenir de la saison ${headless ? 4 : season}` : card.specimen?"Spécimen · titre S4 à figer":`Palmarès S${season}${season===3?" · données de test":""}`}</footer>
  </article>;
}
