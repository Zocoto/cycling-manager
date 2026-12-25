import { useId } from "react";

import type { PublicGameNewsPersonVisual, PublicGameNewsTeamVisual } from "@/lib/game/public-game-news";
import { QUADRENNIAL_CHAMPION_JERSEY } from "@/lib/game/quadrennial-games";
import { createRiderAvatarDesign, type RiderAvatarDesign } from "@/lib/rider-avatar";
import { FREE_AGENT_RIDER_JERSEY, type RiderJerseyAppearance } from "@/lib/rider-jersey";
import { useLocale } from "@/components/i18n/locale-provider";
import { AmateurTeamJersey } from "./amateur-team-jersey";
import { ContinentalChampionPattern } from "./continental-champion-pattern";
import { NationalJerseyDesignArtwork } from "./national-jersey-design-artwork";
import { RiderAvatarFace } from "./rider-avatar";
import { SvgCountryFlag } from "./svg-country-flag";
import styles from "./cyclogazette-newspaper.module.css";

type Winner = Extract<PublicGameNewsPersonVisual, { kind: "rider" }>;
const torso = "M294 153 Q311 146 341 140 H379 Q409 146 426 153 L419 198 Q407 243 412 277 Q361 295 308 277 Q313 243 301 198 Z";

// A single printed illustration per issue. Reuse the rider's features and the
// kit saved with the result, even if the rider has since changed teams.
export function CyclogazetteFinish({ rider, team }: {
  rider: Winner;
  team?: PublicGameNewsTeamVisual | null;
}) {
  const { locale } = useLocale();
  const id = "finish-" + useId().replace(/:/g, "");
  const design = createRiderAvatarDesign({
    profileKey: rider.profileKey, seed: rider.seed, age: rider.age, fallbackKey: "rider",
  });
  const jersey = rider.jersey ?? team?.jersey ?? FREE_AGENT_RIDER_JERSEY;
  const { primaryColor, accentColor } = jersey;

  return (
    <svg
      role="img"
      aria-label={locale === "en"
        ? `${rider.label} raises both arms at the finish`
        : `${rider.label} lève les bras à l’arrivée`}
      data-gazette-finish={jersey.status}
      viewBox="0 0 720 360"
      preserveAspectRatio="xMidYMid slice"
      className={styles.finish}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <FinishLine id={id} english={locale === "en"} />
      <defs>
        <clipPath id={id + "-chest"}><path d={torso} /></clipPath>
        <g id={id + "-arm"}>
          <RaisedArm skin={design} jersey={jersey} />
        </g>
      </defs>
      <use href={"#" + id + "-arm"} />
      <use href={"#" + id + "-arm"} transform="translate(720 0) scale(-1 1)" />
      {/* Shorts, then the cropped front of the race kit. */}
      <path d="M309 265 Q286 281 280 360 H346 L361 315 376 360 H440 Q436 287 410 265Z" fill="#15242c"/>
      <path d="M311 286 Q297 303 293 360 M411 286 Q425 303 428 360" fill="none" stroke={accentColor} strokeWidth="7" />
      <path d={torso} fill={primaryColor} stroke="#142C2C" strokeWidth="3" />
      <g clipPath={`url(#${id}-chest)`}>
        <svg x="294" y="139" width="132" height="154" viewBox="0 0 100 140" preserveAspectRatio="none">
          <JerseyFront jersey={jersey} team={team} id={id} />
        </svg>
        <path d="M297 142 Q329 225 326 297 L293 282Z M425 143 Q385 238 397 297 L424 282Z" fill="#0B2321" opacity=".19" />
        <path d="M360 147V285" stroke="#0A1B18" opacity=".24" strokeWidth="2" />
        <path d="M307 235 L333 244 307 242 M412 252 L379 265 414 258" fill="#142C2C" opacity=".23" />
      </g>
      <path d="M331 142 Q360 164 389 142 L386 154 Q360 178 334 154Z" fill={primaryColor} stroke={accentColor} strokeWidth="3" />
      <path d="M344 116 L341 146 Q360 164 379 146 L376 116" fill={design.skinTone} stroke={design.skinShadow} strokeWidth="1.5" />
      <path d="M343 134 L378 140 343 150Z" fill={design.skinShadow} opacity=".68" />
      <g transform="translate(288 47) scale(1.5)">
        <path d="M25 25H71L68 44L28 44Z" fill={design.hairStyle === "bald" || design.hairStyle === "shaved" ? design.skinShadow : design.hairColor} />
        <RiderAvatarFace design={{ ...design, mouthStyle: "open-smile" }} />
        <Helmet jersey={jersey} />
      </g>
      <Handlebars />
    </svg>
  );
}

function RaisedArm({ skin, jersey }: { skin: RiderAvatarDesign; jersey: RiderJerseyAppearance }) {
  return (
    <g>
      <path d="M309 151 L258 110 Q249 91 217 50 L199 64 Q214 107 236 135 L289 185Z"
        fill={skin.skinTone} stroke={skin.skinShadow} strokeWidth="2" />
      <path d="M202 63 Q226 106 244 126 L288 152 283 177 236 134 Q215 106 202 63" fill={skin.skinShadow} opacity=".48" />
      <path d="M222 67 L252 111 M259 119 L278 130" fill="none" stroke={skin.skinHighlight} strokeWidth="4" opacity=".65" />
      <path d="M314 149 Q290 139 274 116 Q252 128 248 150 Q268 177 302 203 Q316 174 314 149Z"
        fill={jersey.primaryColor} stroke="#153033" strokeWidth="2" />
      <path d="M279 121 Q259 129 253 155" fill="none" stroke={jersey.accentColor} strokeWidth="6" />
      <path d="M264 166 Q282 175 308 178 L302 202Z" fill="#102622" opacity=".22" />
      <g transform="translate(206 49) rotate(-32)">
        <path d="M-14 16 L-18 2 -17 -16 Q-12 -23 -6 -20 Q-1 -26 5 -21 Q12 -23 14 -16 L15 -5 Q23 -9 20 2 L13 16Z" fill="#172D30" stroke="#0B2022" strokeWidth="2"/>
        <path d="M-12 -12V-17 M-4 -14V-20 M4 -13V-19 M12 -11V-16" stroke={skin.skinTone} strokeWidth="6" />
        <path d="M-12 -5 Q-2 -10 12 -5 L8 4H-7Z" fill="#41575B" />
        <path d="M-13 12H13" stroke={jersey.accentColor} strokeWidth="5" />
      </g>
    </g>
  );
}

function Helmet({ jersey }: { jersey: RiderJerseyAppearance }) {
  return (
    <g>
      <path d="M24 28 L29 45 Q33 60 43 65 H53 Q63 60 67 45 L72 28" fill="none" stroke="#243334" strokeWidth="1.6" />
      <path d="M21 37 Q18 6 48 6 Q78 6 75 37 Q67 30 48 30 Q29 30 21 37Z" fill="#102626" />
      <path d="M21 32 Q19 6 48 5 Q77 6 75 32 L64 27 Q48 23 32 27Z" fill={jersey.primaryColor} stroke="#0B2826" />
      <path d="M42 6 Q36 10 34 25 L40 24 46 6 M54 6 Q60 10 62 25 L56 24 50 6" fill={jersey.accentColor} />
      <path d="M37 10 Q28 13 27 25 L32 23Z M59 10 Q68 13 69 25 L64 23Z M46 10H50L49 21H47Z" fill="#0A171A" />
      <path d="M23 27 Q26 14 34 12 M44 7H52" fill="none" stroke="white" opacity=".55" strokeWidth="1.3" />
    </g>
  );
}

function Handlebars() {
  return (
    <g>
      <path d="M358 310 L362 370" stroke="#0A1C20" strokeWidth="26" />
      <path d="M357 320 L359 366" stroke="#C1D2CA" strokeWidth="5" />
      <path d="M263 349 Q234 294 274 293 L358 307 446 293 Q486 294 457 349 M259 305 L256 275 M461 305 L464 275"
        stroke="#102328" fill="none" strokeWidth="15" />
      <path d="M262 290 Q265 285 316 297 M405 297 Q454 285 458 290 M365 304 Q410 293 451 324 M356 304 Q310 293 269 324"
        stroke="#586A6D" fill="none" strokeWidth="2" />
      <rect x="342" y="294" width="36" height="26" rx="8" fill="#24393B" stroke="#0B181E" strokeWidth="3" />
      <path d="M349 300H371" stroke="#91ABA7" strokeWidth="3" />
    </g>
  );
}

function JerseyFront({ jersey, team, id }: {
  jersey: RiderJerseyAppearance;
  team?: PublicGameNewsTeamVisual | null;
  id: string;
}) {
  if (jersey.status === "world-champion") {
    return <>{["#2166B1", "#E32636", "#111111", "#F2C94C", "#16834A"].map((fill, index) =>
      <rect key={fill} y={38 + 9 * index} width="100" height="9" fill={fill} />)}</>;
  }
  if (jersey.status === "continental-champion" && jersey.continentCode) {
    return <ContinentalChampionPattern continentCode={jersey.continentCode} width={100} height={140} />;
  }
  if (jersey.status === "quadrennial-champion") {
    return <image href={QUADRENNIAL_CHAMPION_JERSEY} width="100" height="140" preserveAspectRatio="xMidYMid slice" />;
  }
  if ((jersey.status === "national-champion" || jersey.status === "national-team") && jersey.countryCode) {
    return jersey.nationalDesign ? (
      <svg width="100" height="140" viewBox="25 9 70 115" preserveAspectRatio="none">
        <NationalJerseyDesignArtwork countryCode={jersey.countryCode} design={jersey.nationalDesign} idPrefix={id} />
      </svg>
    ) : <SvgCountryFlag countryCode={jersey.countryCode} x={0} y={0} width={100} height={140} />;
  }
  const kit = team?.jerseyArtwork;
  if (kit?.kind === "amateur") {
    return (
      <svg width="100" height="140" viewBox="74 65 112 199" preserveAspectRatio="none">
        <svg width="260" height="300"><AmateurTeamJersey jersey={kit.jersey} className="h-full w-full" /></svg>
      </svg>
    );
  }
  const src = kit?.kind === "sponsor" ? kit.imagePath : jersey.imagePath;
  return src ? (
    <svg width="100" height="140" viewBox="101 107 398 483" preserveAspectRatio="none">
      <image href={src} width="600" height="750" />
    </svg>
  ) : null;
}

function FinishLine({ id, english }: { id: string; english: boolean }) {
  return (
    <g>
      <defs>
        <pattern id={id + "-checks"} width="24" height="24" patternUnits="userSpaceOnUse">
          <rect width="24" height="24" fill="#FFF8DF" />
          <path d="M0 0H12V12H0Z M12 12H24V24H12Z" fill="#193D36" />
        </pattern>
        <pattern id={id + "-crowd"} width="82" height="73" patternUnits="userSpaceOnUse">
          <path d="M-10 73 Q1 20 24 48 Q42 -1 61 48 Q74 23 92 69" fill="#386F63" />
          <path d="M33 53 L23 17 M50 36 L64 11 M8 67 L6 24" fill="none" stroke="#386F63" strokeWidth="7" />
          <circle cx="13" cy="33" r="10" fill="#386F63" />
          <circle cx="42" cy="19" r="10" fill="#386F63" />
          <circle cx="68" cy="36" r="10" fill="#386F63" />
          <path d="M6 74 Q11 47 28 51 Q40 52 43 75M46 74Q71 33 90 74" fill="#255049" />
          <circle cx="26" cy="48" r="10" fill="#255049" />
          <circle cx="68" cy="48" r="9" fill="#255049" />
        </pattern>
        <g id={id + "-side"}>
          <path d="M0 119 L72 76 126 116 189 91 339 200H0Z" fill="#9FBDB1" />
          <path d="M0 108 L58 113 103 154 173 132 274 176 360 200H0Z" fill="#729D8C" />
          <path d="M0 134 Q55 125 105 144 T238 171 L334 222 H0Z" fill="#518475" />
          <path d="M36 136 L42 58" stroke="#173E39" strokeWidth="3" />
          <path d="M42 59 Q73 52 102 73 L40 88" fill="currentColor" />
          <path d="M0 122 L248 172 295 229 0 287Z" fill={`url(#${id}-crowd)`} />
          <path d="M0 208 L290 190 288 214 0 320Z" fill="#F9F3DA" />
          <path d="M0 219 L291 194 290 210 0 304Z" fill="#173F38" />
          <path d="M0 277 L42 226 70 223 26 269Z M44 264 L81 223 109 220 70 256Z M123 244 L148 215 174 211 148 237Z" fill="#ECCC67" />
          <path d="M0 323 L275 222 0 351Z" fill="#FDF2CF" />
          <path d="M111 26H156V197L111 202Z" fill="#214C42" />
          <path d="M146 56H156V197L146 199Z" fill="#163630" />
          <path d="M118 71H139V117H118Z" fill={`url(#${id}-checks)`} />
          <path d="M118 142 L139 122 V133 L118 153Z M118 164 L139 144V155L118 175Z" fill="#F2C94C" />
        </g>
      </defs>
      <rect width="720" height="360" fill="#D6E6DD" />
      <circle cx="553" cy="86" r="80" fill="#FFF4CE" />
      <path d="M18 45 Q67 10 119 43H211L111 53H0 M402 115 L534 99 649 110 720 103V115Z" fill="#FEF9DF" />
      <path d="M0 195H720V360H0Z" fill="#778682" />
      <path d="M0 324H720V360H0Z" fill={`url(#${id}-checks)`} />
      <use href={"#" + id + "-side"} color="#D45140" />
      <use href={"#" + id + "-side"} color="#F6C044" transform="translate(720 0) scale(-1 1)" />
      <path d="M99 18H621V68H99Z" fill="#112D2A" />
      <path d="M99 18H621V60H99Z" fill="#1B493F" />
      <path d="M99 56H621" stroke="#F0C450" strokeWidth="4" />
      <path d="M110 24H181V48H110Z M539 24H610V48H539Z" fill={`url(#${id}-checks)`} />
      <text x="360" y="46" fill="#FFF9DF" fontFamily="Arial, sans-serif" fontSize="27" letterSpacing="6" fontWeight="900" textAnchor="middle">
        {english ? "FINISH" : "ARRIVÉE"}
      </text>
      <g fill="none" strokeWidth="5" strokeLinecap="butt">
        <path d="M20 92l9 5M185 104l6 -11M239 23l12 -5M446 159l7 -8M581 237l8 9M673 117l-4 9M73 174l11 6M262 209l-6 10" stroke="#F9C746"/>
        <path d="M94 118l-3 10M167 163l-5 9M280 89l11 6M439 20l5 -9M534 114l-8 9M651 51l7 8M473 262l8 5M213 296l12 -3" stroke="#D24D3D"/>
        <path d="M65 36l8 -4M222 182l8 -5M455 91l7 -8M498 187l11 -2M615 153l-4 10M55 278l6 -13" stroke="#FFFCDB"/>
      </g>
    </g>
  );
}
