import { memo, useId, type CSSProperties } from "react";

import { SvgCountryFlag } from "@/components/game/svg-country-flag";
import { ContinentalChampionPattern } from "@/components/game/continental-champion-pattern";
import { NationalJerseyDesignArtwork } from "@/components/game/national-jersey-design-artwork";
import { QUADRENNIAL_GAMES_EMBLEM } from "@/lib/game/quadrennial-games";
import { getTeamKitPattern } from "@/lib/game/race-visuals";
import type { RiderSimulationInput } from "@/lib/game/race-simulation";
import {
  getRaceCyclistJerseyVisual,
  getRaceCyclistSkinPalette,
} from "@/components/game/race-cyclist";
import type { RiderJerseyPattern } from "@/lib/rider-jersey";
import type { RaceRiderVisualEffort } from "@/lib/game/race-visual-motion";

import styles from "./race-cyclist.module.css";

type Kit = ReturnType<typeof getRaceCyclistJerseyVisual>;
type Skin = ReturnType<typeof getRaceCyclistSkinPalette>;
type Palette = ReturnType<typeof getRaceCyclistTeamHelmetPalette>;
type Pose = "seated" | "standing" | "victory" | "aero" | "top";

// The frame stays still against the road. Only the rider's upper body rocks
// about the bars. Both legs share a crank with a half-turn phase difference.
const CADENCE: Record<RaceRiderVisualEffort, number> = {
  steady: 0.65,
  sheltered: 0.76,
  relay: 0.54,
  chase: 0.52,
};

function timing(id: string, duration: number): CSSProperties {
  // Multiply before reducing so sequential rider IDs are well separated.
  const phase = (stableRaceVisualHash(id) * 37) % 97;
  return {
    "--cycle": `${duration}s`,
    "--phase": `${-(phase / 97).toFixed(3)}s`,
  } as CSSProperties;
}

export const SideRaceCyclist = memo(function SideRaceCyclist({
  rider,
  isMoving = true,
  className = "h-12 w-[5.25rem]",
  celebrating = false,
  timeTrial = false,
  rearDiscWheel = false,
  effort = "steady",
  ridingPose = "seated",
}: {
  rider: RiderSimulationInput;
  isMoving?: boolean;
  className?: string;
  celebrating?: boolean;
  timeTrial?: boolean;
  rearDiscWheel?: boolean;
  effort?: RaceRiderVisualEffort;
  ridingPose?: "seated" | "standing";
}) {
  const visual = getRaceCyclistJerseyVisual(rider);
  const helmet = getRaceCyclistTeamHelmetPalette(rider);
  const skin = getRaceCyclistSkinPalette(rider);
  const morphology = getRaceCyclistMorphology(rider);
  const uid = `side-${useId().replace(/:/g, "")}`;
  const label = `${rider.name} · ${rider.teamName} · ${visual.label}`;
  const pose = celebrating ? "victory" : timeTrial ? "aero" : ridingPose;
  const standing = pose === "standing";
  const cycle = standing ? 0.79 : celebrating ? 0.85 : CADENCE[effort];
  const hip = standing ? "translate(37 15.3)" : "translate(32.4 16.5)";
  const leg = { skin, helmet, width: morphology.breadthScale, standing };
  const hardEffort = effort === "relay" || effort === "chase";

  return (
    <svg
      viewBox="0 0 90 56"
      role="img"
      aria-label={label}
      data-race-cyclist-effort={effort}
      data-race-cyclist-direction="finish-right"
      data-race-cyclist-scale="broadcast-aligned"
      data-race-cyclist-pose={standing ? "standing-climb" : "seated"}
      data-race-rider-morphology={morphology.profile}
      data-race-rider-height-cm={rider.physiology?.heightCm}
      data-race-rider-weight-kg={rider.physiology?.weightKg}
      data-race-pedal-cycle-duration={`${cycle}s`}
      style={timing(rider.id, cycle)}
      className={`${className} cm-race-cyclist overflow-visible ${isMoving ? styles.moving : ""} cm-race-cyclist-effort-${effort}`}
    >
      <title>{label}</title>
      <defs>
        <linearGradient id={`${uid}-frame`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={helmet.secondary} />
          <stop offset=".45" stopColor={helmet.primary} />
          <stop offset="1" stopColor="#0E2023" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x2="0" y2="1">
          <stop stopColor="#14202B" />
          <stop offset=".55" stopColor="#43505A" />
          <stop offset="1" stopColor="#131F2A" />
        </linearGradient>
      </defs>

      <ellipse cx="45" cy="54.7" rx="39" ry="1.25" fill="#101D24" opacity=".29" />
      {isMoving && hardEffort && (
        <path
          aria-hidden="true"
          data-race-cyclist-airflow={effort}
          className="cm-race-cyclist-airflow"
          d="M5 10h14M-5 15h18M3 20h5"
          stroke="#EAF7F3"
          strokeWidth=".75"
          strokeLinecap="round"
        />
      )}
      <g
        data-race-pedal-rig="synchronized"
        data-race-pedaling={isMoving ? "active" : "still"}
        data-race-rider-proportions="bike-anchored"
      >
        <g transform={hip}>
          <Leg {...leg} side="rear" />
        </g>
        <Crank side="rear" accent={helmet.primary} />
        <RaceBike uid={uid} palette={helmet} timeTrial={timeTrial} disc={rearDiscWheel} />
        <Crank side="front" accent={helmet.primary} />
        <g transform={hip}>
          <Leg {...leg} side="front" />
        </g>
      </g>
      <g
        className={isMoving && !celebrating
          ? `${styles.rock} ${standing ? "cm-bike-standing" : "cm-bike-bob"}`
          : undefined}
        data-race-rider-proportions="physiology-scaled"
      >
        <g transform={getVisualScaleMatrix({
          scaleX: morphology.breadthScale,
          scaleY: morphology.heightScale,
          originX: standing ? 37 : 32.4,
          originY: standing ? 15.3 : 16.5,
        })}>
          <Torso rider={rider} pose={pose} visual={visual} uid={uid} />
          <RiderHead
            skin={skin}
            helmet={helmet}
            glasses={timeTrial || stableRaceVisualHash(rider.id) % 3 !== 0}
            pose={pose}
          />
        </g>
        {pose === "victory" ? (
          <VictoryArms skin={skin} visual={visual} />
        ) : (
          <Arms pose={pose} visual={visual} skin={skin} />
        )}
      </g>
    </svg>
  );
});

function RaceBike({ uid, palette, timeTrial, disc }: {
  uid: string;
  palette: Palette;
  timeTrial: boolean;
  disc: boolean;
}) {
  return (
    <g
      data-detailed-race-bike="true"
      data-race-bike-texture="carbon-metal"
      data-race-bike-detail="competition-road"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Wheel uid={uid} x={20} disc={disc} />
      <Wheel uid={uid} x={70} />
      <g data-race-bike-component="carbon-frame">
        <path d="M20 40 33.4 24.7 40.5 43.2 20 40M33.4 24.7 61.5 21.3 40.5 43.2" stroke="#101C28" strokeWidth="2.15" />
        <path d="M20 40 33.4 24.7 40.5 43.2 20 40M33.4 24.7 61.5 21.3" stroke={palette.primary} strokeWidth="1.3" />
        <path d="M40.5 43.2 61.9 23.7" stroke="#111C24" strokeWidth="3.3" />
        <path d="M40.5 43.2 61.9 23.7" stroke={`url(#${uid}-frame)`} strokeWidth="2.6" />
        <path d="M32.8 24 61.2 20.6M42 40.7 60.7 23.7" stroke="#FBFEFF" opacity=".72" strokeWidth=".52" />
        <path d="m51 33.7 5-4.5" stroke={palette.accent} strokeWidth="1.45" />
        <path d="M30.6 18 33.4 24.7" stroke="#152232" strokeWidth="1.75" />
        <path d="M26 18.4Q30 18.2 35.8 19" stroke="#101923" strokeWidth="1.9" data-race-bike-detail="anatomic-saddle" />
      </g>
      <g data-race-bike-component="cockpit">
        <path d="M70 40Q64 32 60 17L65 16.6" stroke="#101E2B" strokeWidth="2.3" />
        <path d="M70 40Q63.6 30 61 19" stroke={palette.primary} strokeWidth="1.35" />
        <path d="M69 39Q65 33 60 18" stroke="#EDFAF5" strokeWidth=".48" />
        {timeTrial ? (
          <path d="M60 17H69M58 14H71L74.4 11.6" stroke="#162631" strokeWidth="1.85" data-race-bike-detail="aero-extensions" />
        ) : (
          <path d="M63 16.7H68Q71.8 16.7 71.4 20.5T66.4 24M68 16.4l1-2" stroke="#101C25" strokeWidth="1.85" data-race-bike-detail="professional-drop-bars" />
        )}
      </g>
      <path d="M66 17Q69.9 24.3 62.4 25.3" stroke="#18292B" strokeWidth=".55" data-race-bike-component="cables" />
      <path d="M22 37.4 24 38M66.2 37.2 68 36.3" stroke="#85959F" strokeWidth="1.8" data-race-bike-component="disc-brakes" />
      <g data-race-bike-component="drivetrain">
        <path d="M40 39 20 37.7a2.35 2.35 0 0 0-.2 4.7L40 47.4" stroke="#B6C2C5" strokeWidth=".65" />
        <path d="M20 41.5 17.7 43.7 20.4 46.5 23 43.2" stroke="#15232D" strokeWidth="1.3" data-race-bike-detail="electronic-derailleur" />
        <circle cx="40.5" cy="43.2" r="4.3" fill="#17212A" stroke="#B0C1CE" strokeWidth=".6" />
        <circle cx="40.5" cy="43.2" r="2.9" stroke="#A7BBC5" strokeDasharray="2.8 1.75" strokeWidth="1.15" />
      </g>
      <g data-race-bike-component="hydration" transform="translate(43.2 34.7) rotate(45)">
        <path d="M-1.6-5.8h3.2v1.1l.5 1V4h-4.2v-7.7l.5-1Z" fill="#ECF4F1" stroke="#142329" strokeWidth=".45" />
        <path d="M-1.7-5.8h3.4M-2-.5h4" stroke={palette.primary} strokeWidth="1.5" />
      </g>
    </g>
  );
}

function Wheel({ uid, x, disc = false }: { uid: string; x: number; disc?: boolean }) {
  return (
    <g transform={`translate(${x} 40)`} data-race-wheel={disc ? "rear-disc" : "spoked"} data-race-wheel-detail="professional-road-wheel">
      <circle r="14.7" stroke="#0F1722" strokeWidth="1.7" />
      <circle r="13.8" stroke={`url(#${uid}-rim)`} strokeWidth="1.7" fill={disc ? "#233440" : "none"} />
      <circle r="13" stroke="#E6EDF1" opacity=".73" strokeWidth=".45" />
      <g className={styles.rim}>
        {disc ? (
          <path d="M0 0 11.9-4Q10.6-8 7.3-10Z" fill="#394B56" />
        ) : (
          <path d="M-13 0H13M0-13V13M-11.26-6.5 11.26 6.5M-6.5-11.26 6.5 11.26M-11.26 6.5 11.26-6.5M-6.5 11.26 6.5-11.26"
            stroke="#C1D0D6" strokeWidth=".38" opacity=".68" />
        )}
        <path d="M-10.7-8.6Q-8-12-4-13.2M12.9 4.8Q11.4 8.7 8.1 11.2" stroke="#EFF7FA" strokeWidth=".76" />
      </g>
      <circle r="2.55" stroke="#BCCED5" strokeWidth=".85" strokeDasharray="1.4 .6" />
      <circle r="1.28" fill="#141E2A" />
    </g>
  );
}

function Crank({ side, accent }: { side: "front" | "rear"; accent: string }) {
  return (
    <g transform="translate(40.5 43.2)" className={side === "rear" ? styles.far : undefined}>
      <g className={styles.crank} transform={side === "rear" ? "rotate(180)" : undefined}>
        <path d="M0 0H7.3" stroke="#111D28" strokeWidth="1.8" strokeLinecap="round" />
        <g transform="translate(7.3 0)">
          <g className={styles.shoe} transform={side === "rear" ? "rotate(-180)" : undefined}
            data-race-foot-contact={side} data-race-pedal-platform={side}>
            <path d="M-5-2.6Q-3.1-1.6-2-2.7L.4-1.5Q3.5-.8 2.5.4L-4.8-.2Z"
              fill={side === "front" ? "#FAFBF8" : "#BBCCD4"} stroke="#1B2831" strokeWidth=".52" />
            <path d="m-4.7-1.3 3.2.2" stroke={accent} strokeWidth=".9" />
          </g>
        </g>
      </g>
    </g>
  );
}

function Leg({ side, skin, helmet, width, standing }: {
  side: "front" | "rear";
  skin: Skin;
  helmet: Palette;
  width: number;
  standing: boolean;
}) {
  const far = side === "rear";
  const thigh = standing ? (far ? 66.12 : 35.71) : (far ? 51.42 : 27.61);
  const knee = standing ? (far ? 76.35 : 74.26) : (far ? 86.42 : 70.72);
  const tone = far ? skin.skinShadow : skin.skinTone;
  return (
    <g className={far ? styles.far : undefined} data-race-cyclist-anatomy={`${side}-leg`}>
      <g className={styles.thigh} transform={`rotate(${thigh})`}>
        <g transform="translate(17 0)" data-race-cyclist-joint={`${side}-knee`}>
          <g className={styles.shin} transform={`rotate(${knee})`}>
            <path d="M-.2-1.7Q5-1.5 16.7-1.2L17.1 1.1C10.7.7 8.7 2.7 5.3 2.3Q3.7 2.1-.1 1.5Z"
              fill={tone} stroke={skin.skinShadow} strokeWidth=".45" />
            <path d="M10-1.5H17.2V1.25L10 1.8Z" fill={far ? "#B0C1C9" : "#F6F9FC"} data-race-rider-equipment="aero-sock" />
            <path d="M10.8-1.4V1.8" stroke={helmet.primary} strokeWidth=".85" />
          </g>
          <circle r="1.8" fill={tone} data-race-cyclist-anatomy="articulated-kneecap" />
        </g>
        <g transform={`scale(1 ${width})`}>
          <path d="M8-3.4Q11.8-3.8 17.4-1.8C19.5-1.2 19.2 1.6 17 1.8L8 3.4Z" fill={tone} />
          <path d="M-4.6-.3C-4.8-5.4 4.7-5.7 11-3.6L10 3.6Q-4.2 5.5-4.6-.3Z"
            fill={far ? "#121B23" : "#192735"} data-race-cyclist-anatomy="pelvis" />
          <path d="M-3.4-1.8Q1-4.5 9.3-2.8L5.8-1.4Z" fill={helmet.primary} data-race-shorts-detail="compression-panels" />
          <path d="M10.2-3.6 9.1 3.7" stroke={helmet.secondary} strokeWidth="1.15" />
          <path d="M8.8-3.8 7.8 3.5" stroke={helmet.accent} strokeWidth=".52" />
        </g>
      </g>
    </g>
  );
}

const TORSO = {
  seated: "M29.5 14.5Q36.5 6.1 46.8 5.2Q54 4.7 56.9 9.5L53.9 15.1C50 17.5 45.7 16 42.6 18.8L38 21.7Z",
  aero: "M29.5 14.5Q38 7.3 50 7.2Q55.6 7.2 56.7 10L53.9 15.3C49.3 17.2 45.8 16 42.6 18.8L38 21.7Z",
  standing: "M34.2 13.5C33.8 9.2 41.3 3.1 48.1 2Q54 1 57.8 6.6L54.7 11.6C50.3 13.5 48.1 12.2 45.2 16L41 19Z",
  victory: "M42 10C39.8 12.3 39.2 16.1 39.8 20.7L40.8 25.7C44.1 27.2 49.9 27.2 53.2 25.8L55.6 20C56.7 15.7 55 11.9 52.6 10C49.5 8.7 45.1 8.7 42 10Z",
  top: "M32 15Q42 15.4 51 12C56 10.1 61.2 13.6 61.2 17V25C61.2 28.4 56 31.9 51 30Q42 26.6 32 27Z",
};

// Place the kit along the spine. The same 100 × 140 fabric panel therefore
// follows posture changes, including the overhead sprint camera.
const PROJECTION: Record<Pose, string> = {
  seated: "translate(43.2 12.8) rotate(65) scale(.137 .167) translate(-50 -70)",
  standing: "translate(45.6 10.2) rotate(58) scale(.137 .153) translate(-50 -70)",
  aero: "translate(43.2 13.2) rotate(71) scale(.128 .169) translate(-50 -70)",
  victory: "translate(47.8 19) scale(.16 .14) translate(-50 -70)",
  top: "translate(46 21) rotate(90) scale(.18 .20) translate(-50 -70)",
};

type TorsoProps = { rider: RiderSimulationInput; visual: Kit; pose: Pose; uid: string };

function Torso({ rider, visual, pose, uid }: TorsoProps) {
  const shape = TORSO[pose];
  const victory = pose === "victory";
  const clip = `${uid}-torso`;
  return (
    <g transform={victory ? "translate(-13 -7) rotate(12 46 27)" : undefined}>
      <defs>
        <clipPath id={clip}><path d={shape} /></clipPath>
        <linearGradient id={`${uid}-light`} x1="0" y1="0" x2={pose === "top" ? "0" : ".4"} y2="1">
          <stop stopColor="#FFFFFF" stopOpacity=".46" />
          <stop offset=".34" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset=".72" stopColor="#102839" stopOpacity=".025" />
          <stop offset="1" stopColor="#091B27" stopOpacity=".47" />
        </linearGradient>
      </defs>
      <path d={shape} fill={visual.primaryColor} stroke="#0C1926" strokeWidth=".8"
        data-race-cyclist-anatomy="torso" data-race-victory-torso={victory ? "upright" : undefined} />
      <g clipPath={`url(#${clip})`}>
        <g transform={PROJECTION[pose]}>
          <KitArtwork rider={rider} visual={visual} uid={uid} />
        </g>
      </g>
      <path d={shape} fill={`url(#${uid}-light)`} data-race-jersey-texture="technical-fabric" />
      {pose === "top" ? (
        <path d="M37 15v12M40 14.5l.5 13" stroke={visual.accentColor} strokeWidth=".5" opacity=".74" />
      ) : (
        <path d={victory ? "M44 10q4 3 8 0" : pose === "standing" ? "M53.6 3.2 56 9" : "M52.4 6.6 55 11.8"}
          fill="none" stroke={visual.secondaryColor} strokeWidth="1.25" data-race-jersey-detail="technical-collar" />
      )}
    </g>
  );
}

function KitArtwork({ rider, visual, uid }: Omit<TorsoProps, "pose">) {
  if (visual.status === "classification-leader") {
    return visual.pattern === "polka-dots" ? (
      <path d="M19 18h.1M72 18h.1M45 51h.1M19 84h.1M72 84h.1M45 117h.1"
        stroke={visual.accentColor} strokeWidth="22" strokeLinecap="round" />
    ) : null;
  }
  if (visual.status === "quadrennial-champion") {
    return <image data-quadrennial-race-jersey href={QUADRENNIAL_GAMES_EMBLEM} x="2" y="38" width="96" height="62" />;
  }
  if (visual.status === "world-champion") {
    return (
      <g data-race-kit="rainbow">
        {["#2166B1", "#E32636", "#111111", "#F2C94C", "#16834A"].map((color, index) => (
          <rect key={color} x="-20" y={34 + index * 13} width="140" height="13" fill={color} />
        ))}
      </g>
    );
  }
  if (visual.status === "continental-champion") {
    return <ContinentalChampionPattern continentCode={visual.continentCode} width={100} height={140} />;
  }
  if (visual.status === "national-champion" || visual.status === "national-team") {
    if (visual.nationalDesign) {
      return (
        <svg width="100" height="140" viewBox="25 9 70 115" preserveAspectRatio="none" overflow="hidden">
          <NationalJerseyDesignArtwork countryCode={visual.countryCode} design={visual.nationalDesign} idPrefix={uid} />
        </svg>
      );
    }
    return <SvgCountryFlag countryCode={visual.countryCode} x={0} y={12} width={100} height={108} />;
  }

  const team = rider.teamJersey;
  const source = team?.status === "sponsored" ? team.imagePath?.trim() : undefined;
  // Share the same 72 × 90 WebP as the standings, including the revision.
  // Some older replays still reference a local PNG without a thumbnail.
  const mini = source?.match(/^\/images\/sponsors\/([a-z0-9-]+\/jersey-(?:classic|modern|bold)(?:-v[0-9]+)?\.webp)(?:\?[^#]*)?$/);
  const local = source && /^\/images\/sponsors\/[a-z0-9-]+\/jersey[\w-]*\.(?:png|webp)$/.test(source);
  const src = mini ? `/images/sponsor-mini/${mini[1]}` : local ? source : undefined;
  const fallback = getTeamKitPattern(rider.teamId);
  const pattern = team?.pattern ?? (fallback === "center_stripe" ? "center" : fallback === "halves" ? "split" : fallback);
  return (
    <g data-race-team-pattern={pattern}>
      <Panel pattern={pattern} color={visual.secondaryColor} />
      {src && (
        <svg width="100" height="140" viewBox="141 105 318 548" preserveAspectRatio="none" overflow="hidden">
          <image data-race-jersey-artwork="official-team-kit" href={src} width="600" height="750" />
        </svg>
      )}
    </g>
  );
}

const PANELS: Record<RiderJerseyPattern, string> = {
  center: "M29 0h42v140H29Z",
  diagonal: "M0 80 100 8v44L0 124Z",
  hoops: "M0 40h100v58H0Z",
  solid: "",
  split: "M50 0h50v140H50Z",
  vertical: "M14 0h24v140H14ZM62 0h24v140H62Z",
  chevron: "M0 22 50 61 100 22V64L50 103 0 64Z",
  quarters: "M0 0h50v70H0ZM50 70h50v70H50Z",
  cross: "M32 0h36v48h32v36H68v56H32V84H0V48h32Z",
  shoulders: "M0 0h100v47H0Z",
  checkerboard: "M0 0h33v47H0ZM67 0h33v47H67ZM33 47h34v46H33ZM0 93h33v47H0ZM67 93h33v47H67Z",
  wave: "M0 67Q61 65 100 7v40Q61 105 0 107Z",
  pinstripes: "M13 0h8v140h-8ZM35 0h8v140h-8ZM57 0h8v140h-8ZM79 0h8v140h-8Z",
};

function Panel({ pattern, color }: { pattern: RiderJerseyPattern; color: string }) {
  return PANELS[pattern] ? <path d={PANELS[pattern]} fill={color} /> : null;
}

function Arms({ pose, visual, skin }: { pose: "seated" | "aero" | "standing"; visual: Kit; skin: Skin }) {
  const aero = pose === "aero";
  const up = pose === "standing";
  return (
    <g data-race-cyclist-joint="front-shoulder" strokeLinejoin="round" strokeLinecap="round">
      <path d={aero ? "M53 11 57 16 72 13" : "M52 11 56 20 67.8 16.6"}
        stroke={skin.skinShadow} strokeWidth="2.8" fill="none" />
      <path
        d={aero
          ? "M54.2 13 54.6 16.4Q54.6 18 57 17L74.4 12.4 73.5 10.7 58 13.6 57 10Z"
          : up
            ? "M53 10 57 19Q57.9 20.6 60 20L69 17 68 14.9 60 16.6 57 8Z"
            : "M52.5 14 57 21.3Q58 23.2 60.5 22L68.8 17.3 68 15.2 60 18.4 56 12Z"}
        fill={skin.skinTone} stroke={skin.skinShadow} strokeWidth=".48" data-race-cyclist-anatomy="front-forearm"
      />
      <g transform={up ? "translate(1.7 -3)" : aero ? "translate(1 1)" : undefined}>
        <path d="M49 10.3C48.5 6.6 53.1 5.3 55 8.7L58.6 14.6 53 17.3Z"
          fill={visual.primaryColor} stroke="#162427" strokeWidth=".42" data-race-cyclist-anatomy="front-upper-arm" />
        <path d="m52.8 15 4.2-2.2" stroke={visual.secondaryColor} strokeWidth="2.1" />
        <path d="m53.4 16.1 4.4-2.2" stroke={visual.accentColor} strokeWidth=".78" />
        <path d="M49.7 9Q51.4 6.6 53.5 8" stroke="white" opacity=".46" strokeWidth=".75" fill="none" />
      </g>
      <path d={aero ? "M72.5 12.1 74.4 11.4" : "M67.2 16.2 69.1 16.8"}
        stroke="#101E27" strokeWidth="3.5" data-race-rider-equipment="glove" />
    </g>
  );
}

function RiderHead({ pose, skin, helmet, glasses }: { pose: Pose; skin: Skin; helmet: Palette; glasses: boolean }) {
  const aero = pose === "aero";
  const victory = pose === "victory";
  return (
    <g transform={victory ? "translate(39 -2) rotate(-23)" : pose === "standing" ? "translate(60.5 3.7)" : aero ? "translate(61.5 7.5)" : "translate(59.3 6.3)"}>
      <path d="M-1.6 1-4.9 3.6" stroke={skin.skinShadow} strokeWidth="4.25" />
      <path d="M-3.8 0Q-2.3-5.3 3.9-2L4.4.4 5.6 2 4.6 2.4 3.7 4.9Q1.5 5.4-1.7 2.6Z"
        fill={skin.skinTone} stroke={skin.skinShadow} strokeWidth=".52" data-race-cyclist-anatomy="head" />
      <path d="M-2.2 1.4 1 2.8 4 2.1 3.5 4.6Q.6 4.7-2.2 1.4Z"
        fill={skin.skinShadow} opacity=".42" data-race-face-detail="skin-volume" />
      <path d="M-3.4-1.5-.8 2.1 2 4.5M-.8 2.1.1-.9"
        stroke="#182A31" strokeWidth=".6" fill="none" data-race-rider-equipment="helmet-y-strap" />
      {glasses ? (
        <g data-race-face-equipment="wraparound-glasses">
          <path d="M-1-.8 5.4-.2 4.6 1.7 2.5 1.4 1 0-1 .1Z" fill="#133746" />
          <path d="m2 .2 2.8.25" stroke="#7AE0ED" strokeWidth=".56" />
        </g>
      ) : <circle cx="3.2" cy=".5" r=".51" fill="#202830" />}
      <g data-race-helmet-team-colors="true" data-race-time-trial-helmet={aero ? "aero" : undefined}>
        <path d={aero ? "M-12 .5Q-4-5.3 0-5.2Q5.3-5.2 5.8-.4L-2-.7-5 1Z"
          : "M-5.8 1.2C-6.1-5.3.8-6.7 4-3.8Q5.5-2.6 5.7-.5L-.7-1.1-3.1 1Z"}
          stroke="#12212D" strokeWidth=".72" fill={helmet.primary} data-race-helmet-texture="vented-shell" />
        <path d="M-5.2-.3Q-2.9-5.3 3.9-2.8L-.5-2.7Z" fill={helmet.secondary} />
        <path d="M-3.6-2.8Q.2-5 3.3-3.1" stroke="#FFFFFF" strokeWidth=".56" opacity=".76" fill="none" />
        <path d="M-1.8-2.2 4.6-1.5" stroke={helmet.accent} strokeWidth=".85" strokeDasharray={aero ? undefined : "1.6 .8"} />
      </g>
    </g>
  );
}

function VictoryArms({ skin, visual }: { skin: Skin; visual: Kit }) {
  return (
    <g transform="translate(-10 -7)">
      <g data-race-victory-pose="arms-raised" data-race-victory-torso="upright" className="cm-victory-arms">
        <path d="M43 14C41 11 39.2 7.3 37 4C35 1 34-2.2 34-6M53 14C55 11 56.8 7.3 59 4C61 1 62-2.2 62-6"
          fill="none" stroke={skin.skinTone} strokeWidth="3.15" strokeLinecap="round" />
        <path d="M44 14 40 8M52 14 56 8" stroke={visual.primaryColor} strokeWidth="4.8" strokeLinecap="round" />
        <path d="M34-6v-1M62-6v-1" stroke="#172732" strokeWidth="3.8" strokeLinecap="round" />
      </g>
    </g>
  );
}

export const TopRaceCyclist = memo(function TopRaceCyclist({
  rider,
  isMoving = true,
  celebrating = false,
}: {
  rider: RiderSimulationInput;
  isMoving?: boolean;
  celebrating?: boolean;
}) {
  const visual = getRaceCyclistJerseyVisual(rider);
  const helmet = getRaceCyclistTeamHelmetPalette(rider);
  const skin = getRaceCyclistSkinPalette(rider);
  const morphology = getRaceCyclistMorphology(rider);
  const uid = `top-${useId().replace(/:/g, "")}`;
  const label = `${rider.name} · ${rider.teamName} · ${visual.label}`;
  return (
    <svg
      viewBox="0 0 90 42"
      role="img"
      aria-label={label}
      data-race-rider-morphology={morphology.profile}
      data-race-cyclist-scale="broadcast-aligned"
      data-race-rider-height-cm={rider.physiology?.heightCm}
      data-race-rider-weight-kg={rider.physiology?.weightKg}
      style={timing(rider.id, celebrating ? .85 : .49)}
      className={`h-10 w-24 cm-race-cyclist overflow-visible ${isMoving ? styles.moving : ""}`}
    >
      <title>{label}</title>
      <g fill="none" strokeLinecap="round" data-detailed-race-bike="true">
        <path d="M4 21H34M56 21H86" stroke="#101822" strokeWidth="2.15" />
        <path d="M4 20.6H34M56 20.6H86" stroke="#CAD3D4" opacity=".65" strokeWidth=".52" />
        <path d="M19 21 34 17H57M19 21 34 25H57M60 19 70 21 60 23" stroke={helmet.primary} strokeWidth="1.7" />
        <path d="M68 10H73Q76 10 76 12L71 13V29L76 30Q76 32 73 32H68" stroke="#142631" strokeWidth="1.9" />
      </g>
      <g transform={getVisualScaleMatrix({
        scaleX: morphology.heightScale,
        scaleY: morphology.breadthScale,
        originX: 47,
        originY: 21,
      })} data-race-rider-proportions="physiology-scaled">
        <g className={styles.sprint}>
          {[false, true].map((far) => (
            <g key={String(far)} transform={far ? "translate(0 42) scale(1 -1)" : undefined} className={far ? styles.far : undefined}>
              <g className={styles.stride}>
                <path d="M35 17 45 12 41 13.3" stroke={skin.skinTone} strokeWidth="4.3" fill="none" strokeLinecap="round" />
                <path d="M31 17 42 13.4" stroke="#182837" strokeWidth="5.1" strokeLinecap="round" />
                <path d="m40.8 11.6 1.1 3.9" stroke={helmet.secondary} strokeWidth="1.2" />
              </g>
              {!celebrating && (
                <g strokeLinecap="round" fill="none">
                  <path d="M53 16 61 10 72 11" stroke={skin.skinTone} strokeWidth="3" />
                  <path d="M53 16 61 10" stroke={visual.primaryColor} strokeWidth="5" />
                  <path d="m58.7 9.2 3.5 3.7" stroke={visual.secondaryColor} strokeWidth="1.7" />
                  <path d="M70.7 11 73 11" stroke="#1D2D37" strokeWidth="3.6" />
                </g>
              )}
            </g>
          ))}
          <path d="M36 15Q24 14 24 21T36 27Z" fill="#192A38" />
          <path d="M30 15V27" stroke={helmet.primary} strokeWidth="1.6" />
          <Torso rider={rider} pose="top" visual={visual} uid={uid} />
          {celebrating && (
            <g data-race-victory-pose="arms-raised" data-race-victory-torso="upright" className="cm-victory-arms">
              <path d="M55 15 61 7 70 2M55 27 61 35 70 40"
                fill="none" stroke={skin.skinTone} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M55 15 59 9M55 27 59 33" stroke={visual.primaryColor} strokeWidth="5.3" />
            </g>
          )}
          <path d="M59 21H69" stroke={skin.skinTone} strokeWidth="6.8" />
          <g data-race-helmet-team-colors="true">
            <path d="M58 21Q59 16 65 16Q70 16 70 21Q70 26 65 26Q59 26 58 21Z"
              fill={helmet.primary} stroke="#152430" strokeWidth=".7" />
            <path d="M59 21H69" stroke={helmet.secondary} strokeWidth="2" />
            <path d="M61 18.7H68M61 23.3H68" stroke={helmet.accent} strokeWidth=".83" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
});

export function getRaceCyclistTeamHelmetPalette(
  rider: Pick<
    RiderSimulationInput,
    "teamPrimaryColor" | "teamSecondaryColor" | "teamJersey"
  >,
) {
  return {
    primary: rider.teamJersey?.primaryColor ?? rider.teamPrimaryColor,
    secondary: rider.teamJersey?.secondaryColor ?? rider.teamSecondaryColor,
    accent: rider.teamJersey?.accentColor ?? "#FFFFFF",
  };
}

export function getRaceCyclistMorphology(
  rider: Pick<RiderSimulationInput, "id" | "physiology">,
) {
  const physiology = rider.physiology;
  if (
    !physiology ||
    !Number.isFinite(physiology.heightCm) ||
    !Number.isFinite(physiology.weightKg) ||
    physiology.heightCm < 145 ||
    physiology.weightKg < 40
  ) {
    return {
      heightScale: 1,
      breadthScale: 1,
      bobAmplitudePx: 1.5,
      profile: "neutral" as const,
    };
  }

  const bodyMassIndex =
    physiology.weightKg / (physiology.heightCm / 100) ** 2;
  const heightScale = roundVisualScale(
    clampVisual(1 + (physiology.heightCm - 177) * 0.004, 0.94, 1.06),
  );
  const breadthScale = roundVisualScale(
    clampVisual(1 + (bodyMassIndex - 21.7) * 0.018, 0.94, 1.08),
  );
  const profile =
    bodyMassIndex <= 20.5
      ? "slender"
      : bodyMassIndex >= 23
        ? "powerful"
        : physiology.heightCm >= 184
          ? "tall"
          : "balanced";

  return {
    heightScale,
    breadthScale,
    bobAmplitudePx: roundVisualScale(
      clampVisual(1.35 + (physiology.weightKg - 68) * 0.008, 1.15, 1.68),
    ),
    profile,
  };
}

function stableRaceVisualHash(value: string) {
  return [...value].reduce(
    (total, character) =>
      (total * 31 + character.charCodeAt(0)) >>> 0,
    17,
  );
}

function roundVisualScale(value: number) {
  return Math.round(value * 1000) / 1000;
}

function clampVisual(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function getVisualScaleMatrix({
  scaleX,
  scaleY,
  originX,
  originY,
}: {
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
}) {
  const offsetX = roundVisualScale(originX * (1 - scaleX));
  const offsetY = roundVisualScale(originY * (1 - scaleY));
  return `matrix(${scaleX} 0 0 ${scaleY} ${offsetX} ${offsetY})`;
}
