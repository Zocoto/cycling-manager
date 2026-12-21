import { memo, useId, type CSSProperties, type ReactNode } from "react";

import type { RaceSceneryKind } from "@/lib/game/race-visuals";

export const RaceSceneryBackdrop = memo(function RaceSceneryBackdrop({
  kind,
  isMoving,
  showSpectators,
}: {
  kind: RaceSceneryKind;
  isMoving: boolean;
  showSpectators: boolean;
}) {
  const detailId = `race-scenery-detail-${useId().replace(/:/g, "")}`;

  return (
    <div
      aria-hidden="true"
      data-detailed-race-scenery={kind}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background: "linear-gradient(#317B9A42, #F9F4D972 24%, #F8E9C9 40%, #8FA786 67%)",
      }}
    >
      <SceneryTrack id={`${detailId}-far`} layer="far" isMoving={isMoving}>
        <SceneryAtmospherePanel kind={kind} />
      </SceneryTrack>
      <SceneryTrack id={`${detailId}-near`} layer="near" isMoving={isMoving}>
        <DetailedSceneryPanel kind={kind} showSpectators={showSpectators} detailId={detailId} />
      </SceneryTrack>
    </div>
  );
});

// Both halves of a scrolling track are identical. Reference one drawing so
// React only mounts the buildings, vegetation and their paint servers once.
function SceneryTrack({
  id,
  layer,
  isMoving,
  children,
}: {
  id: string;
  layer: "far" | "near";
  isMoving: boolean;
  children: ReactNode;
}) {
  const motion = layer === "far" ? "cm-race-scenery-scroll-far" : "cm-race-scenery-scroll";
  return (
    <div
      data-race-scenery-track="right-to-left"
      data-race-scenery-parallax={layer}
      className={`absolute inset-y-0 left-0 w-[200%] ${isMoving ? motion : ""}`}
    >
      <svg viewBox="0 0 2000 320" preserveAspectRatio="none" className="h-full w-full">
        <defs>
          <clipPath id={`${id}-clip`}>
            <rect width="1000" height="320" />
          </clipPath>
        </defs>
        {/* One unit of overlap hides the antialiased edge between copies. */}
        <g id={id} clipPath={`url(#${id}-clip)`} transform="scale(1.001 1)" data-race-scenery-tile={layer}>
          {children}
        </g>
        <use href={`#${id}`} x="1000" data-race-scenery-copy="seamless" />
      </svg>
    </div>
  );
}

export const RaceBiotopeForeground = memo(function RaceBiotopeForeground({
  kind,
  roadLeftY,
  roadRightY,
  isMoving,
}: {
  kind: RaceSceneryKind;
  roadLeftY: number;
  roadRightY: number;
  isMoving: boolean;
}) {
  const foregroundId = `race-biotope-foreground-${useId().replace(/:/g, "")}`;
  const slopeTravelY = roadRightY - roadLeftY;
  const tileHeight = 324 - Math.min(roadLeftY, roadRightY);
  const foregroundColors: Record<RaceSceneryKind, string> = {
    forest: "#466F50",
    fields: "#A6AC60",
    meadow: "#84AC64",
    coast: "#C9B585",
    village: "#738956",
    urban: "#8F9890",
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1000 320"
      preserveAspectRatio="none"
      data-race-biotope-foreground={kind}
      data-race-biotope-foreground-flow="slope-corrected"
      className="pointer-events-none absolute inset-0 z-[7] h-full w-full overflow-hidden"
    >
      <defs>
        <clipPath id={foregroundId}>
          <rect width="1000" height={tileHeight} />
        </clipPath>
        <linearGradient id={`${foregroundId}-shade`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="65">
          <stop stopColor="#0E2720" stopOpacity="0.36" />
          <stop offset="0.08" stopColor="#F6EDB4" stopOpacity="0.18" />
          <stop offset="0.45" stopColor="#244635" stopOpacity="0.14" />
          <stop offset="1" stopColor="#082E29" stopOpacity="0.49" />
        </linearGradient>
      </defs>
      <g
        data-race-biotope-foreground-track="slope-corrected"
        className={isMoving ? "cm-race-biotope-foreground-scroll" : undefined}
        style={
          {
            "--cm-race-biotope-foreground-travel-y": `${(-slopeTravelY / 320) * 100}%`,
          } as CSSProperties
        }
      >
        {/* The verge follows the entire incline, including the hidden half
            of the loop. Never clamp plants to the bottom of the viewport. */}
        <g transform={`matrix(1 ${slopeTravelY / 1000} 0 1 0 ${roadLeftY})`}>
          <g id={`${foregroundId}-tile`} clipPath={`url(#${foregroundId})`} data-race-biotope-foreground-copy="a">
            <rect width="1000" height={tileHeight} fill={foregroundColors[kind]} />
            <rect width="1000" height={tileHeight} fill={`url(#${foregroundId}-shade)`} />
            <path d="M0 5H1000" stroke="#E1D3A8" strokeWidth="1.2" opacity="0.4" />
            <BiotopeForegroundDetails kind={kind} />
          </g>
          <use href={`#${foregroundId}-tile`} x="1000" data-race-biotope-foreground-copy="b" />
        </g>
      </g>
    </svg>
  );
});

function BiotopeForegroundDetails({ kind }: { kind: RaceSceneryKind }) {
  if (kind === "urban") {
    return (
      <g data-race-biotope-foreground-detail="urban-pavement">
        <path d="M0 10H1000M0 31H1000M0 57H1000" stroke="#3B5755" strokeWidth="1.4" opacity="0.6" />
        <path d="M0 12H1000M0 32H1000" stroke="#EFEEE1" strokeWidth="1.2" opacity="0.65" />
        <path d="M0 21H1000M25 44H1000" stroke="#485E59" strokeDasharray="1 49" strokeWidth="20" opacity="0.55" />
        {[135, 582, 879].map((x) => (
          <g key={x} transform={`translate(${x} 12)`}>
            <path d="M0 12h27l6 3H4Z" fill="#43554E" opacity="0.5" />
            <rect width="28" height="12" rx="1.8" fill="#3E514E" stroke="#D3DDD4" strokeWidth="0.8" />
            <path d="M4 6h21" stroke="#95A7A1" strokeWidth="8" strokeDasharray="1 3" />
          </g>
        ))}
      </g>
    );
  }

  const details = {
    forest: "forest-ferns",
    fields: "field-crop-edge",
    meadow: "meadow-flower-verge",
    coast: "coastal-verge",
    village: "village-verge",
  };
  return (
    <g data-race-biotope-foreground-detail={details[kind]}>
      <path d="M0 19q34 9 67 2l93 4 41-4-16 5 74 9 66-10 45 4 22-4 137 8 51-12 69 5 27-4 32 6 112 4 72-13 65 6 43-6v126H0Z" fill="#173D33" opacity="0.16" />
      <path d="M4 15h65m14 4h27m61-7h88m7 4h18m109-4h52m63 6h31m52-4h106m53 3h83m71-4h68" stroke="#F7E2A3" strokeWidth="1.6" opacity="0.56" />
      {kind === "village" ? (
        <>
          <path d="M0 39H1000" stroke="#847862" strokeWidth="13" />
          <path d="M0 39H1000" stroke="#DFD7AC" strokeWidth="12" strokeDasharray="1 47" />
          <path d="M0 32H1000" stroke="#C9C595" strokeWidth="4" />
        </>
      ) : null}
      {[38, 89, 205, 312, 346, 489, 534, 641, 740, 759, 874, 959].map((x, index) => (
        <g key={x} transform={`translate(${x} ${26 + (x % 18)}) scale(${index % 2 ? "-1" : "1"} 1)`}>
          <path d="M-26 1q14-5 41-3l11 3-32 3Z" fill="#1B392D" opacity="0.29" />
          {kind === "coast" || (kind === "forest" && index % 3 === 0) ? (
            <>
              <path d="M-25 0l6-10 13-3L4 0Z" fill={kind === "coast" ? "#8A7961" : "#6F7F70"} />
              <path d="M-25 0l6-10 13-3-7 11Z" fill="#F2E5B9" opacity="0.52" />
            </>
          ) : null}
          <path d="M0 1Q-6-10-13-15Q0-12 2-4Q1-15 9-22L6-5Q11-13 22-14L9-5 26-8 9 0Z" fill={kind === "fields" ? "#A37E34" : "#315C3B"} />
          <path d="M1 0Q-3-9-9-16L4-6 7-20 8-7 18-13 10-3 17-5 9 0Z" fill={kind === "fields" ? "#F0CF70" : "#80A452"} />
          {kind === "fields" ? (
            <path d="M0 0v-17m0 7 6-7m-6 2-4-7m4 10-5-4" stroke="#F0DB93" strokeWidth="2" strokeLinecap="round" />
          ) : null}
          {kind === "meadow" || kind === "village" ? (
            <path d="M-9-14h.1m14 1h.1m10 3h.1" stroke={index % 3 ? "#FFE496" : "#F2C2B2"} strokeWidth="4" strokeLinecap="round" />
          ) : null}
        </g>
      ))}
    </g>
  );
}

function SceneryAtmospherePanel({ kind }: { kind: RaceSceneryKind }) {
  return (
    <g data-race-scenery-atmosphere="continuous">
      <g fill="#FFFAE9" opacity="0.62">
        <path d="M99 62q18-4 42-4 20-14 40-6 34-28 68-3 15-1 35 9l42 3-109 3-29-2Z" />
        <path d="M397 34q21-2 39-2 15-12 33-5 5-7 18-7 18 1 32 10l67 4Z" opacity="0.76" />
        <path d="M651 63q28-6 64-7 16-8 26-6 24-19 49-9 10-1 23 8 11-2 29 5l66 6Z" />
        <path d="M142 68h46m604-2h49m7 0h19M424 39h71" stroke="#FFFFFF" strokeWidth="2" />
      </g>
      {kind === "coast" ? (
        <g data-race-horizon="archipelago">
          <path d="M0 94l32 2 38-7 38-3 37-12 30 1 24 11 32 1 39 9 54 1 41 8H0ZM480 103l28-11 38-3 36-9 44 11 47 5 31 7ZM766 103l39-10 34-2 30-10 16 1 25-11 56 13 34 10v12Z" fill="#739897" opacity="0.56" />
          <path d="M0 101H1000V173H0Z" fill="#76ABAE" />
          <path d="M0 99H1000M30 104h141m80-1h117m34 1h93m269-1h63" stroke="#FFF6CF" strokeWidth="2" opacity="0.72" />
        </g>
      ) : kind === "urban" ? (
        <g data-race-horizon="skyline">
          <path d="M0 104h23V74h53v15h36V50h47v20h62V41h19V30h6v11h10v45h32V68h18V54h47v38h75V63h64v34h16V69h19V42h41v41h69V54h75v37h41V32h39v34h41v25h65V56h29v20h27v28h46v73H0Z" fill="#7D9F9F" opacity="0.42" />
          <path d="M0 122h25V96h55V72h55v25h55V67h20l24-12 22 12h26v29h33V73h73v24h60V88h36V54h33v34h34V71h46v23h71V82h48V60h22v22h42v22h62V71h53v21h51v-8h32v38h22v55H0Z" fill="#6F908D" opacity="0.8" />
          <path d="M217 76h55m-55 11h55m53-6h44m125-16h15m-15 10h15m176 18h81m-81 9h81m136 2h48" stroke="#F2E5C5" strokeWidth="5" strokeDasharray="4 5" opacity="0.62" />
        </g>
      ) : kind === "forest" || kind === "meadow" ? (
        <g data-race-horizon="alpine-ridge" transform={kind === "meadow" ? "translate(0 26) scale(1 .82)" : undefined}>
          <path d="M0 86l74 5 38-17 32-1 56-22 52 14 62-4 45 18 55-16 33 8 43-21 34 5 22-9 72 29 86-24 42 17 42-3 45 24 70-32 31 5 66 24v103H0Z" fill="#ACC0BD" />
          <path d="M0 108l73-13 57-3 28-14 20 1 49-20 19 6 59-29 17 16 21 5 19 22 30-6 54 23 54-3 20-7 50 10 54-35 22 1 34-28 17 11 21 4 22 21 10-1 20 12 33-3 50 25 77-25 34 2 36 28v91H0Z" fill="#689193" />
          <path d="M305 36l-11 26 18 6-14 5-21-5-38 17-28-3-33 10 48-33 20 6ZM680 34l-14 33-10-4-10 11-16-2-26 13-16 1 36-25 22 1Z" fill="#A4BCB1" />
          <path d="M263 57l42-21 17 16 21 5 19 22-27-15-9 2-23-18-11 10 1-7-17 10ZM620 64l26-2 34-28 17 11 21 4 22 21-26-13-15-1-18-13-2 9-9-2-14 13-13 4Z" fill="#F9F3DB" opacity="0.94" />
          <path d="M0 121l86-18 25-1 72-15 96 24 59-17 54-6 66 23 55-13 81 20 59-19 47 2 42-18 57 9 77 22 68-10 56 17v60H0Z" fill="#568178" />
        </g>
      ) : (
        <g data-race-horizon="stone-viaduct">
          <path d="M0 95q89 1 151-19l44-3q60-21 111-2l86 22 110 1q91-1 174-27 53 5 111-5l41 5q97 26 172 28v85H0Z" fill="#90ACA0" />
          <path d="M0 109q112-11 196-21 56-2 128 12l149 9q67 5 198-23 125-22 201 7l128 16v66H0Z" fill="#699178" />
          <path d="M288 151V81H620V151H603V115a20 20 0 0 0-40 0v36h-11v-36a20 20 0 0 0-40 0v36h-11v-36a20 20 0 0 0-40 0v36h-11v-36a20 20 0 0 0-40 0v36h-11v-36a20 20 0 0 0-40 0v36h-11v-36a20 20 0 0 0-40 0v36Z" fill="#BDAE8E" />
          <path d="M288 82h332M288 86h332" stroke="#FAEDCE" strokeWidth="2" />
          <path d="M112 92l17-14h28l14 14m515-6 19-9 18 9 27-10 29 9" fill="#9B7060" />
          <path d="M120 91v12h43V91ZM688 85v10h77V85ZM727 86V62h12v24" fill="#DBD1AD" />
          <path d="M725 62l8-21 8 21Z" fill="#606F6D" />
        </g>
      )}
      <path d="M350 51q6-5 11 1 3-6 10-5m14 8q5-4 8 0 3-5 8-4M573 73q6-6 13-1 3-5 10-4" fill="none" stroke="#365652" opacity="0.73" strokeWidth="1.25" />
    </g>
  );
}

function DetailedSceneryPanel({
  kind,
  showSpectators,
  detailId,
}: {
  kind: RaceSceneryKind;
  showSpectators: boolean;
  detailId: string;
}) {
  return (
    <g data-race-biotope-fidelity="enhanced">
      <defs>
        <pattern
          id={`${detailId}-micro-lines`}
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <path d="M2 4h4.2M13 14h3.1" stroke="#FFFDF4" strokeWidth="0.16" opacity="0.22" />
          <path d="M7 18h2.6" stroke="#071A17" strokeWidth="0.13" opacity="0.16" />
        </pattern>
        <pattern
          id={`${detailId}-ground-fibers`}
          width="20"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <path d="M2 10 5 2m4 8 2-5m6 5-3-4" stroke="#274F35" strokeWidth="0.7" opacity="0.52" />
          <path d="m5 8 7-1m2-4 4-1" stroke="#D9E5C5" strokeWidth="0.35" opacity="0.42" />
        </pattern>
        {kind === "urban" ? (
          <pattern
            id={`${detailId}-windows`}
            width="18"
            height="17"
            patternUnits="userSpaceOnUse"
          >
            <rect x="4" y="2" width="10" height="11" fill="#385C5E" stroke="#EEE5CB" strokeWidth="1" />
            <path d="M4.5 2.5h9l-9 10Z" fill="#A3C9C6" opacity="0.7" />
            <path d="M3 14h12M9 2v10" stroke="#EDE4CD" strokeWidth="1" />
          </pattern>
        ) : null}
        {kind === "village" ? (
          <>
            <pattern
              id={`${detailId}-tiles`}
              width="12"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <rect width="12" height="7" fill="#765043" />
              <path d="M0 1h12M0 6h12M6 1v5M0 6v1" stroke="#D99D7E" strokeWidth="0.7" opacity="0.72" />
              <path d="M1 2h4m2 2h4" stroke="#4E352E" strokeWidth="0.35" opacity="0.55" />
            </pattern>
            <pattern
              id={`${detailId}-stonework`}
              width="25"
              height="10"
              patternUnits="userSpaceOnUse"
            >
              <rect width="25" height="10" fill="#8F8878" />
              <path d="M0 5h25M8 0v5m10 0v5M4 5v5" stroke="#D6CEBC" strokeWidth="0.75" opacity="0.72" />
              <path d="M2 2h5m7 1h8M6 8h7" stroke="#655F53" strokeWidth="0.38" opacity="0.55" />
            </pattern>
            <pattern
              id={`${detailId}-stucco`}
              width="9"
              height="9"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="2" cy="2.5" r="0.34" fill="#FFFFFF" opacity="0.34" />
              <circle cx="7" cy="5" r="0.28" fill="#534A3D" opacity="0.2" />
              <path d="M1 7q2-1 4 0" fill="none" stroke="#FFFFFF" strokeWidth="0.22" opacity="0.28" />
            </pattern>
          </>
        ) : null}
        <linearGradient id={`${detailId}-atmosphere`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#C5E7F5" stopOpacity="0" />
          <stop offset="0.4" stopColor="#FFEFBD" stopOpacity="0.12" />
          <stop offset="0.75" stopColor="#1B4438" stopOpacity="0.08" />
          <stop offset="1" stopColor="#192F2A" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      {/* The upper road edge is at y=173 on the flat (138 in time trials).
          Keep landmarks above it and continue the verge down steep grades. */}
      <path d="M0 148H1000V260H0Z" fill={kind === "urban" ? "#919B8D" : kind === "coast" ? "#C6B182" : "#7F9D61"} />
      {kind === "forest" ? <ForestDetails /> : null}
      {kind === "fields" ? <FieldDetails /> : null}
      {kind === "meadow" ? <MeadowDetails /> : null}
      {kind === "coast" ? <CoastDetails /> : null}
      {kind === "village" ? (
        <g transform="translate(0 -40) scale(1 .92)">
          <VillageDetails
            tilesId={`${detailId}-tiles`}
            stoneworkId={`${detailId}-stonework`}
            stuccoId={`${detailId}-stucco`}
          />
        </g>
      ) : null}
      {kind === "urban" ? (
        <g transform="scale(1 .79)">
          <UrbanDetails windowsId={`${detailId}-windows`} />
        </g>
      ) : null}
      <g transform="translate(0 -58)">
        <AmbientRoadsideDetails kind={kind} stoneworkId={`${detailId}-stonework`} />
        {showSpectators && (kind === "village" || kind === "urban") ? <DetailedRoadsideSpectators /> : null}
      </g>
      <path
        d="M0 164C125 151 210 151 330 164S545 177 665 164 880 151 1000 164V237H0Z"
        fill={`url(#${detailId}-ground-fibers)`}
        opacity={kind === "urban" ? 0.16 : 0.48}
        data-race-scenery-texture="ground-fibers"
      />
      <rect
        width="1000"
        height="210"
        fill={`url(#${detailId}-atmosphere)`}
        data-race-scenery-depth="atmosphere"
      />
      <rect y="108" width="1000" height="106" fill={`url(#${detailId}-micro-lines)`} opacity="0.55" />
    </g>
  );
}

function ForestDetails() {
  return (
    <g transform="translate(0 -57)">
      <path d="M0 180Q97 173 162 178T366 180Q503 157 587 175T756 184Q854 159 904 170T1000 180V233H0Z" fill="#426F5A" />
      <path d="M0 197Q164 169 274 194T530 202Q629 177 767 191T1000 197V231H0Z" fill="#254F40" />
      <g data-race-biotope-detail="forest-light-shafts" opacity="0.13" fill="#F0E8B3">
        <path d="m148 155 32 52h34l-41-52Zm40-7 37 59h11l-39-59Z" />
        <path d="m555 152 48 59h52l-72-59Zm40 0 70 59h15l-72-59Z" />
      </g>
      <g data-race-biotope-detail="forest-canopy-depth" data-race-biotope-grounding="understory-baseline-207">
        {[32, 63, 117, 153, 182, 199, 252, 279, 314, 387, 419, 448, 505, 533, 556, 602, 651, 668, 737, 808, 839, 861, 942, 972].map((x, index) => {
          const y = 207 + index % 4;
          const scale = 0.45 + (x % 41) / 80;
          return index % 5 === 1 ? (
            <FineDeciduousTree key={x} x={x} y={y} scale={scale} />
          ) : (
            <FineConifer key={x} x={x} y={y} scale={scale} />
          );
        })}
      </g>
      <path
        d="M0 205q21-1 35-8 26-9 58 2l66-2q18-17 43-6 28-4 64 11l43-4q18-7 31 1l24-4q29-21 56-3 19-4 43 4l51 8 81-4q29-11 45-6 31-4 55 6l50 1q48-4 61-16 32-5 50 10 41-4 75 4l69 6v32H0Z"
        fill="#173D30"
        data-race-biotope-detail="forest-undergrowth"
      />
      <path d="M0 215l71-15 80 13 44-7 80 9 61-14 40 7 39-9 74 8 28 9 73-3 76-13 68 12 70-12 71 8 63-4 62 11v22H0Z" fill="#42734B" />
      <g data-race-biotope-detail="forest-rocks" stroke="#34443B" strokeWidth="1">
        <path d="m96 210 9-13 18-3 15 16Z" fill="#748077" />
        <path d="m102 204 9-5 9 1" fill="none" stroke="#A8B0A7" opacity="0.7" />
        <path d="m456 212 7-10 14-4 17 14Z" fill="#68776D" />
        <path d="m746 211 10-15 20-2 13 17Z" fill="#78867B" />
        <path d="m755 204 10-5 11 1" fill="none" stroke="#B1B8AE" opacity="0.65" />
      </g>
    </g>
  );
}

function FieldDetails() {
  return (
    <g transform="translate(0 -61)">
      <path d="M0 166Q167 141 343 174T641 169Q833 137 1000 166V240H0Z" fill="#82A661" />
      <path d="M0 184Q180 140 377 180T705 174Q815 161 1000 184V240H0Z" fill="#D9B55D" />
      <path d="M0 195Q213 166 383 196T719 185Q870 163 1000 195V240H0Z" fill="#AEB55B" />
      <g data-race-biotope-detail="crop-furrows">
        <path d="M70 171l140-12-47 20-96 7ZM328 180l97 16 24-4-95-13ZM600 189l154-27 79 5-161 29Z" fill="#F1D683" />
        <path d="M19 202l59-17 163-15-64 8-65 19ZM332 189l217 28 149-27 126 8-49 14-266 13Z" fill="#6F944B" />
        <path d="M8 174Q122 154 235 161M384 183l79 14M742 173l149-6M21 202q112-25 242-8" fill="none" stroke="#EBD185" strokeWidth="2" />
      </g>
      <FineDeciduousTree x={380} y={179} scale={0.48} />
      <FineDeciduousTree x={414} y={185} scale={0.34} />
      <FineDeciduousTree x={827} y={185} scale={0.46} />
      <g data-race-biotope-detail="hay-bales" stroke="#806837" strokeWidth="0.8">
        {[148, 284, 653].map((x, index) => (
          <g key={x} transform={`translate(${x} ${190 + index * 5})`}>
            <ellipse cx="0" cy="12" rx="18" ry="5" fill="#6B5A31" opacity="0.28" />
            <circle cx="0" cy="0" r={index === 1 ? 9 : 12} fill="#D4B45B" />
            <circle cx="0" cy="0" r={index === 1 ? 5 : 7} fill="none" stroke="#9D803C" strokeWidth="1.2" />
            <path d="M-8-7q9 8 15 2M-10 5q8-4 18 1" fill="none" stroke="#E7CE7A" />
          </g>
        ))}
      </g>
      <g transform="translate(493 181)" data-race-biotope-detail="farm-machinery">
        <ellipse cx="20" cy="22" rx="34" ry="4" fill="#273D31" opacity="0.2" />
        <circle cx="0" cy="15" r="11" fill="#252C29" stroke="#A8B1AA" strokeWidth="1.5" />
        <circle cx="36" cy="17" r="7" fill="#252C29" stroke="#A8B1AA" strokeWidth="1.2" />
        <circle cx="0" cy="15" r="4" fill="#C8A73D" />
        <circle cx="36" cy="17" r="2.8" fill="#C8A73D" />
        <path d="M-1 3h29l9 14H7Z" fill="#397D4E" stroke="#214D34" strokeWidth="1.2" />
        <path d="M8 3V-9h15l8 12" fill="#9CC9C1" stroke="#214D34" strokeWidth="1.2" />
        <path d="M11-6h9v8h-9Z" fill="#CDE4DE" opacity="0.75" />
        <path d="M-8 4h11M25-11h8" stroke="#E4C653" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g transform="translate(735 122)">
        <path d="M0 89V9" stroke="#EEE8D7" strokeWidth="4" />
        <circle cx="0" cy="9" r="5" fill="#EEE8D7" />
        <g stroke="#F8F6EF" strokeWidth="2.2" strokeLinecap="round">
          <path d="M0 9 38-4M0 9-31-15M0 9-7 48" />
        </g>
      </g>
      <g transform="translate(860 159)">
        <path d="M0 49h99l16 5H31Z" fill="#365235" opacity="0.47" />
        <path d="M82 0l17 11v38H82Z" fill="#A59568" />
        <rect width="82" height="49" fill="#D8C59E" stroke="#665A43" strokeWidth="1.3" />
        <path d="M-7 1 41-25 89 1Z" fill="#875545" stroke="#5B3C32" strokeWidth="1.3" />
        <path d="M41-25l21 1 43 36-19-9Z" fill="#593E37" />
        <path d="M11 48V24h21v24m19 0V18h18v30" fill="#73503F" stroke="#50372D" />
        <path d="M3 5h76M7 10h68" stroke="#B7986C" strokeWidth="0.8" />
      </g>
    </g>
  );
}

function MeadowDetails() {
  return (
    <g transform="translate(0 -60)">
      <path d="M0 172C123 151 184 154 332 178S567 183 672 165Q783 142 1000 172V238H0Z" fill="#7EAC60" />
      <path d="M0 183Q156 165 335 190T665 184Q837 155 1000 183V238H0Z" fill="#C5C878" />
      <path d="M0 201C130 190 259 169 362 186S519 196 699 180Q845 169 1000 201V238H0Z" fill="#91B95F" />
      <path d="M460 182q38-4 108-3l112-15 14 2-103 15-92 3-32 6 94 18-22 2-101-20Z" fill="#F8DF99" opacity="0.88" />
      <path d="M0 217l80-16 67 5 103-12 139 12 96-3 89 9 166-17 92 8 104-2 64 16v30H0Z" fill="#729F55" />
      <g data-race-biotope-detail="meadow-tree-line">
        {[34, 69, 142, 175, 356, 386, 549, 569, 589, 719, 816, 895, 933, 962].map((x) => (
          <FineDeciduousTree key={x} x={x} y={176 + (x % 18)} scale={0.23 + (x % 33) / 80} />
        ))}
      </g>
      <path d="M0 217h1000" stroke="#F0DB96" strokeWidth="2" strokeDasharray="3 12 5 31 2 7" data-race-biotope-detail="wildflower-banks" />
      <g data-race-biotope-detail="grazing-animals">
        {["translate(286 200)", "translate(718 202) scale(-.78 .78)"].map((transform) => (
          <g key={transform} transform={transform}>
            <ellipse cx="3" cy="14" rx="19" ry="2.3" fill="#355B39" opacity="0.4" />
            <path d="M-9 4v9m5-9 1 9m9-9v9m3-9 2 9" stroke="#544C44" strokeWidth="2" />
            <path d="M-13 3q-3-7 3-10 6-3 10-1 4-2 10 0 6 6 0 13-8 5-23-2Z" fill="#F8F1D9" />
            <path d="M-12 0q8 6 22 1V5q-5 5-21 0Z" fill="#CCBE9F" />
            <path d="M8-4q2-4 7 1l4 9-5 3-6-4-4-10Z" fill="#57493B" />
          </g>
        ))}
      </g>
      <path d="M0 214h1000" stroke="#E8E2CF" strokeWidth="1.2" strokeDasharray="15 5" opacity="0.7" data-race-biotope-detail="meadow-fence" />
    </g>
  );
}

function CoastDetails() {
  return (
    <g transform="translate(0 -57)">
      <path d="M0 162H1000V232H0Z" fill="#448B9D" data-race-biotope-detail="coastal-water-depth" />
      <path d="M0 180Q225 174 348 185T683 184Q873 193 1000 180V228H0Z" fill="#52A9AC" />
      <path d="M0 205Q120 186 269 199T567 201Q792 180 1000 205V229H0Z" fill="#89C7B6" />
      <g data-race-biotope-detail="coastal-foam" fill="none" stroke="#EDFAF8" strokeLinecap="round">
        <path d="M8 172h87m72-4h39m66-2h65m20 6h52m215-3h34m170-3h76M175 178h168m159 7h85m168 2h82" strokeDasharray="15 10 5 4 25 4" opacity="0.55" />
        <path d="M0 191q68-6 147 1t154 2m64-6q56-8 128-3m42 11q100-6 185-3m144-5q39-8 136 3" strokeWidth="2.2" strokeDasharray="37 14 16 6 10 4" opacity="0.68" />
        <path d="M64 206h87m22-4h41m149 2h39m29-4h65m180 5h76" strokeWidth="1.7" opacity="0.85" />
      </g>
      <g transform="translate(243 142) scale(.71)">
        <path d="M0 41h64l-12 7H14Z" fill="#2D595A" />
        <path d="M30 4 3 35h27ZM33 0v36H59Z" fill="#FFFAE5" />
        <path d="M33 8v9l12 16h6Z" fill="#DE9657" />
      </g>
      <g data-race-biotope-detail="coastal-birds" fill="none" stroke="#324A48" strokeWidth="1.15" opacity="0.78">
        <path d="M142 104q7-7 14 0 7-7 14 0M327 86q6-6 12 0 6-6 12 0M770 111q8-8 16 0 8-8 16 0" />
      </g>
      <g transform="translate(615 148)" data-race-biotope-detail="coastal-sailboat">
        <path d="M0 35h64L53 42H10Z" fill="#F7F0DE" stroke="#4D6866" strokeWidth="1.2" />
        <path d="M31 35V-5l27 34H34Z" fill="#FFFDF4" stroke="#537B7B" strokeWidth="1.1" />
        <path d="M29 2 8 30h21Z" fill="#E76F51" stroke="#765047" strokeWidth="1" />
        <path d="M31-5v42" stroke="#3B5551" strokeWidth="1.4" />
      </g>
      <g data-race-biotope-detail="rocky-headland">
        <path d="M736 225l34-13 22-4 10-10 34-1 16-9 19 6 21-1 17 10 16 2 24 11 20 9Z" fill="#937C5A" />
        <path d="M770 212l22-4 10-10 34-1 16-9 19 6 21-1 17 10-29-3-39 6-20-4-22 8Z" fill="#D1C198" />
        <path d="M785 214l17-5 5 1-7 6Zm39-11-6 10 28-4 7-5Zm60-2 15 11 9-5Z" fill="#5D664E" />
      </g>
      <g transform="translate(872 121)" data-race-biotope-detail="coastal-lighthouse">
        <path d="m-12 76 5-58H7l5 58Z" fill="#F6F0DB" stroke="#485D59" strokeWidth="1.2" />
        <path d="M-8 37H8l2 12h-19Z" fill="#C64B49" />
        <path d="M1 20H7l5 56H1Z" fill="#434D49" opacity="0.3" />
        <path d="M-9 18h18v9H-9Z" fill="#294B50" stroke="#E8E4D6" strokeWidth="1" />
        <path d="m-12 18 12-10 12 10Z" fill="#C64B49" stroke="#6F3432" strokeWidth="1" />
        <path d="M0 8V1M-12 28h24M-4 18v9m8-9v9" stroke="#384B48" strokeWidth="1.2" />
        <path d="M-2 76v-9h5v9ZM-1 53h3v5h-3Z" fill="#39403D" />
        <path d="M8 22l76-15v29Z" fill="#FFECB3" opacity="0.28" />
      </g>
      <path d="M774 213q15-9 34-3 8-7 29-8 18 4 25-2 22-8 34 3 28 2 32 11Z" fill="#627948" data-race-biotope-detail="coastal-dune-grass" />
      <path d="M199 179h96m298 14h119" stroke="#DCF1D7" strokeWidth="1.65" strokeDasharray="3 7 11 4 30 3" opacity="0.8" />
    </g>
  );
}

function VillageDetails({
  tilesId,
  stoneworkId,
  stuccoId,
}: {
  tilesId: string;
  stoneworkId: string;
  stuccoId: string;
}) {
  return (
    <>
      <path d="M0 198C135 189 205 191 320 198S535 205 665 198 865 190 1000 198V219H0Z" fill="#456948" opacity="0.42" />
      <StoneBourgHouse tilesId={tilesId} stoneworkId={stoneworkId} />
      <TallVillageHouse tilesId={tilesId} stuccoId={stuccoId} />
      <VillageCafe tilesId={tilesId} stuccoId={stuccoId} />
      <WideFarmHouse tilesId={tilesId} stoneworkId={stoneworkId} stuccoId={stuccoId} />
      <MansardVillageHouse tilesId={tilesId} stuccoId={stuccoId} />
      <VillageSeamTree x={0} />
      <VillageSeamTree x={1000} />
      <path d="M0 210C120 205 210 206 330 210S545 214 665 210 880 206 1000 210" fill="none" stroke="#294D35" strokeWidth="8" opacity="0.92" data-race-scenery-seam-zone="neutral" />
      {[80, 235, 392, 605, 795, 925].map((x, index) => (
        <g key={x} transform={`translate(${x} 211)`}>
          <circle r={index % 2 ? 8 : 6.5} fill={index % 2 ? "#315F43" : "#477650"} />
          <path d="M-5 1q5-9 10 0" fill="none" stroke="#8BB06F" strokeWidth="1.1" opacity="0.72" />
          <circle cx="-3" cy="-3" r="1.7" fill="#D8C56F" opacity="0.72" />
        </g>
      ))}
    </>
  );
}

function StoneBourgHouse({
  tilesId,
  stoneworkId,
}: {
  tilesId: string;
  stoneworkId: string;
}) {
  return (
    <g
      data-race-building-archetype="stone-bourg-house"
      data-race-building-proportion="widened-facade"
      transform="translate(-4 0) scale(1.06 1)"
    >
      <path d="M70 111h154l16 10v89H70Z" fill="#17261E" opacity="0.16" />
      <path d="M70 109h154v101H70Z" fill="#AAA18D" stroke="#574F42" strokeWidth="1" />
      <path d="M70 109h154v101H70Z" fill={`url(#${stoneworkId})`} opacity="0.76" data-race-building-texture="exposed-stone" />
      <path d="m224 109 16 10v91h-16Z" fill="#746C5D" stroke="#514B41" strokeWidth="0.8" data-race-building-detail="side-wall-depth" />
      <path d="M55 110 92 88l132 7 16 24-16-10H70Z" fill={`url(#${tilesId})`} stroke="#563E35" strokeWidth="1.15" data-race-building-detail="roof-depth" />
      <path d="M56 110 92 88l132 7" fill="none" stroke="#E5B99B" strokeWidth="1.5" opacity="0.7" />
      <rect x="169" y="82" width="13" height="24" fill="#796557" stroke="#4B3D35" strokeWidth="0.9" />
      <path d="M166 83h19" stroke="#4B3D35" strokeWidth="2.4" />
      <g data-race-building-detail="slate-dormer">
        <path d="M117 99v-17h31v19" fill="#817363" stroke="#51463B" strokeWidth="0.9" />
        <path d="m112 84 21-15 20 15Z" fill="#5A4841" stroke="#E3B397" strokeWidth="0.9" />
        <rect x="124" y="82" width="15" height="14" fill="#71969B" stroke="#EEE7D7" strokeWidth="1" />
      </g>
      <FacadePatina x={70} y={109} width={154} height={101} />
      <DetailedVillageWindow x={86} y={126} shutter="#4C665D" />
      <DetailedVillageWindow x={143} y={122} width={21} height={24} />
      <DetailedVillageWindow x={190} y={127} shutter="#4C665D" />
      <DetailedVillageWindow x={88} y={168} height={22} />
      <DetailedVillageWindow x={186} y={169} height={21} />
      <path d="M132 210v-31q0-13 14-13t14 13v31Z" fill="#5A4437" stroke="#E1CDA8" strokeWidth="1.1" />
      <path d="M146 167v43M134 182h24" stroke="#2D2823" strokeWidth="0.8" opacity="0.7" />
      <path d="M68 108h158" stroke="#263A33" strokeWidth="2.4" data-race-building-detail="rain-gutter" />
      <path d="M69 108v99" stroke="#41544D" strokeWidth="1.8" />
      <path d="M76 201h140" stroke="#D7C8AD" strokeWidth="2.4" opacity="0.72" />
    </g>
  );
}

function TallVillageHouse({
  tilesId,
  stuccoId,
}: {
  tilesId: string;
  stuccoId: string;
}) {
  return (
    <g
      data-race-building-archetype="tall-town-house"
      data-race-building-proportion="widened-facade"
      transform="translate(-39 0) scale(1.15 1)"
    >
      <path d="M255 91h129l12 8v111H255Z" fill="#17261E" opacity="0.15" />
      <path d="M255 89h129v121H255Z" fill="#C9C1A8" stroke="#5C594F" strokeWidth="0.9" />
      <path d="M255 89h129v121H255Z" fill={`url(#${stuccoId})`} opacity="0.52" data-race-building-texture="weathered-stucco" />
      <path d="m384 89 13 9v112h-13Z" fill="#8C8776" stroke="#5B554A" strokeWidth="0.75" />
      <path d="M246 91 271 67h99l22 24Z" fill={`url(#${tilesId})`} stroke="#5A4037" strokeWidth="1.1" />
      <path d="M253 91h134" stroke="#2E3D38" strokeWidth="2.2" />
      <path d="M269 68h101" stroke="#E6B69B" strokeWidth="1.3" />
      <FacadePatina x={255} y={89} width={129} height={121} />
      <DetailedVillageWindow x={270} y={105} height={25} shutter="#4F655A" />
      <DetailedVillageWindow x={319} y={101} height={27} />
      <DetailedVillageWindow x={355} y={107} width={19} height={23} />
      <DetailedVillageWindow x={269} y={153} width={20} height={25} />
      <DetailedVillageWindow x={349} y={153} width={20} height={24} shutter="#4F655A" />
      <g data-race-building-detail="wrought-iron-balcony">
        <path d="M301 146h45l4 5h-53Z" fill="#6A6257" stroke="#303B36" strokeWidth="0.9" />
        <path d="M301 132v14h45v-14M307 133v13m7-13v13m7-13v13m7-13v13m7-13v13m6-13v13" fill="none" stroke="#263B35" strokeWidth="0.8" />
        <rect x="310" y="142" width="16" height="4" rx="1" fill="#5B4738" />
        <circle cx="315" cy="141" r="2.2" fill="#B84D4D" />
        <circle cx="322" cy="141" r="2" fill="#D8B248" />
      </g>
      <path d="M303 210v-29h35v29Z" fill="#4A3B34" stroke="#E7DAC2" strokeWidth="1" />
      <path d="M320.5 182v28" stroke="#1D2824" strokeWidth="0.8" />
      <path d="M382 90v117" stroke="#40534C" strokeWidth="1.7" data-race-building-detail="rain-gutter" />
    </g>
  );
}

function VillageCafe({
  tilesId,
  stuccoId,
}: {
  tilesId: string;
  stuccoId: string;
}) {
  return (
    <g data-race-building-detail="village-cafe" data-race-building-archetype="street-cafe" data-race-building-proportion="wide-commercial-frontage">
      <path d="M410 139h181l12 7v64H410Z" fill="#17261E" opacity="0.16" />
      <path d="M410 137h181v73H410Z" fill="#BFA77E" stroke="#574A3D" strokeWidth="0.95" />
      <path d="M410 137h181v73H410Z" fill={`url(#${stuccoId})`} opacity="0.46" data-race-building-texture="weathered-stucco" />
      <path d="M401 139 438 116h136l27 23Z" fill={`url(#${tilesId})`} stroke="#5E4237" strokeWidth="1.05" />
      <path d="M411 137h180" stroke="#2E3E38" strokeWidth="2.3" />
      <FacadePatina x={410} y={137} width={181} height={73} />
      <rect x="449" y="125" width="103" height="15" rx="2" fill="#173B31" stroke="#E9DAB9" strokeWidth="1" />
      <text x="500.5" y="135.4" textAnchor="middle" fontSize="8" fontWeight="900" letterSpacing="1.4" fill="#F2D986">CAFÉ DU COL</text>
      <path d="M421 151h158v17H421Z" fill="#A8463F" stroke="#F3E7CF" strokeWidth="0.9" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((stripe) => (
        <path key={stripe} d={`M${426 + stripe * 20} 151v17`} stroke="#FFF4DF" strokeWidth="8" opacity="0.9" />
      ))}
      <path d="M421 168q10 8 20 0 10 8 20 0 10 8 20 0 10 8 20 0 10 8 20 0 10 8 20 0 10 8 20 0 9 7 18 0" fill="none" stroke="#7E312D" strokeWidth="1.2" />
      <rect x="425" y="174" width="47" height="34" fill="#638B8F" stroke="#F4EDDD" strokeWidth="1.35" />
      <path d="M428 177 467 202M429 191h40" stroke="#C7E2DF" strokeWidth="1.1" opacity="0.72" />
      <rect x="531" y="174" width="46" height="34" fill="#638B8F" stroke="#F4EDDD" strokeWidth="1.35" />
      <path d="M534 177 572 202M534 191h40" stroke="#C7E2DF" strokeWidth="1.1" opacity="0.72" />
      <path d="M485 210v-37h32v37Z" fill="#3C342E" stroke="#E9DDC7" strokeWidth="1" />
      <rect x="490" y="178" width="22" height="13" fill="#6C9294" stroke="#DCE8E3" strokeWidth="0.7" />
      <g transform="translate(433 209)" data-race-building-detail="cafe-terrace">
        <path d="M0 0v-15m-11 4h22M-8-11l-4-8h24l-4 8Z" fill="#D7C28D" stroke="#51473C" strokeWidth="0.8" />
        <path d="M-8 0-5-9M8 0 5-9" stroke="#39433E" strokeWidth="1.2" />
      </g>
      <g transform="translate(564 209)" data-race-building-detail="cafe-terrace">
        <path d="M0 0v-14m-10 4h20M-7-10l-4-8h22l-4 8Z" fill="#D7C28D" stroke="#51473C" strokeWidth="0.8" />
        <path d="M-7 0-4-8M7 0 4-8" stroke="#39433E" strokeWidth="1.2" />
      </g>
    </g>
  );
}

function WideFarmHouse({
  tilesId,
  stoneworkId,
  stuccoId,
}: {
  tilesId: string;
  stoneworkId: string;
  stuccoId: string;
}) {
  return (
    <g data-race-building-archetype="wide-farm-house" data-race-building-proportion="wide-farmstead">
      <path d="M620 111h185l14 9v90H620Z" fill="#17261E" opacity="0.17" />
      <path d="M620 109h185v101H620Z" fill="#CFBE9D" stroke="#5E5447" strokeWidth="0.95" />
      <path d="M620 109h185v101H620Z" fill={`url(#${stuccoId})`} opacity="0.55" data-race-building-texture="weathered-stucco" />
      <path d="M609 111 650 85h133l32 26Z" fill={`url(#${tilesId})`} stroke="#614438" strokeWidth="1.1" />
      <path d="M615 111h197" stroke="#263C35" strokeWidth="2.4" />
      <FacadePatina x={620} y={109} width={185} height={101} />
      <rect x="735" y="82" width="14" height="24" fill="#856B58" stroke="#4F3F34" strokeWidth="0.9" />
      <path d="M732 83h20" stroke="#4F3F34" strokeWidth="2.3" />
      <DetailedVillageWindow x={640} y={126} width={18} height={24} shutter="#526B5B" />
      <DetailedVillageWindow x={692} y={121} width={19} height={27} />
      <DetailedVillageWindow x={762} y={127} width={17} height={23} shutter="#526B5B" />
      <path d="M640 210v-42h51v42Z" fill="#594738" stroke="#E5D3B1" strokeWidth="1.1" />
      <path d="M665.5 168v42M640 182h51" stroke="#2C2823" strokeWidth="1" />
      <path d="M718 210v-39h28v39Z" fill="#5A4438" stroke="#E5D3B1" strokeWidth="1" />
      <path d="M732 172v38" stroke="#2C2823" strokeWidth="0.8" />
      <path d="M786 210v-48h44v48Z" fill={`url(#${stoneworkId})`} stroke="#5F584C" strokeWidth="0.9" data-race-building-detail="stone-annex" />
      <path d="m780 163 29-19 28 19Z" fill="#675048" stroke="#E2B89D" strokeWidth="0.9" />
      <path d="M796 210v-28h25v28Z" fill="#493B32" />
      <path d="M622 153h161" stroke="#8E806C" strokeWidth="1" opacity="0.72" />
      <path d="M620 109v98" stroke="#3D5149" strokeWidth="1.7" data-race-building-detail="rain-gutter" />
    </g>
  );
}

function MansardVillageHouse({
  tilesId,
  stuccoId,
}: {
  tilesId: string;
  stuccoId: string;
}) {
  return (
    <g
      data-race-building-archetype="mansard-house"
      data-race-building-proportion="widened-facade"
      transform="translate(-142 0) scale(1.17 1)"
    >
      <path d="M842 120h98l8 7v83H842Z" fill="#17261E" opacity="0.16" />
      <path d="M842 118h98v92H842Z" fill="#B9B7A8" stroke="#575950" strokeWidth="0.9" />
      <path d="M842 118h98v92H842Z" fill={`url(#${stuccoId})`} opacity="0.5" data-race-building-texture="weathered-stucco" />
      <path d="M833 120 852 92h77l20 28Z" fill={`url(#${tilesId})`} stroke="#56423D" strokeWidth="1.1" />
      <path d="M850 93h80" stroke="#D6A88F" strokeWidth="1.3" />
      <g data-race-building-detail="mansard-dormer">
        <path d="M876 107V88h31v20" fill="#6A5D55" stroke="#463A35" strokeWidth="0.9" />
        <path d="m871 90 20-14 21 14Z" fill="#4F4541" stroke="#DDB097" strokeWidth="0.85" />
        <rect x="884" y="91" width="14" height="13" fill="#719A9F" stroke="#F0EBDD" strokeWidth="0.9" />
      </g>
      <FacadePatina x={842} y={118} width={98} height={92} />
      <DetailedVillageWindow x={855} y={132} width={20} height={24} />
      <DetailedVillageWindow x={908} y={132} width={20} height={24} shutter="#5D665D" />
      <DetailedVillageWindow x={855} y={171} width={19} height={21} shutter="#5D665D" />
      <path d="M894 210v-32h28v32Z" fill="#493D37" stroke="#DCD4C3" strokeWidth="0.9" />
      <path d="M908 179v31" stroke="#252824" strokeWidth="0.7" />
      <path d="M940 119v88" stroke="#3E514B" strokeWidth="1.6" data-race-building-detail="rain-gutter" />
    </g>
  );
}

function DetailedVillageWindow({
  x,
  y,
  width = 20,
  height = 23,
  shutter,
}: {
  x: number;
  y: number;
  width?: number;
  height?: number;
  shutter?: string;
}) {
  return (
    <g data-race-building-detail="deep-window" data-race-building-window-proportion="residential">
      <path d={`M${x - 3} ${y - 3}h${width + 6}l-2-2h${-(width + 2)}Z`} fill="#E1D5BE" stroke="#665F53" strokeWidth="0.65" data-race-building-detail="window-lintel" />
      <rect x={x - 2} y={y - 2} width={width + 4} height={height + 4} fill="#665F53" opacity="0.32" />
      <rect x={x} y={y} width={width} height={height} fill="#6C969A" stroke="#F0E9D9" strokeWidth="1.15" />
      <path d={`M${x + 2} ${y + 2}  ${x + width - 2} ${y + height - 3}M${x + width / 2} ${y}v${height}M${x} ${y + height / 2}h${width}`} stroke="#CAE2DF" strokeWidth="0.75" opacity="0.78" />
      <path d={`M${x + 2} ${y + 3}q${width * 0.28} ${height * 0.18} ${width - 4} 0M${x + 2} ${y + height - 4}q${width * 0.3} ${-height * 0.12} ${width - 4} 0`} fill="none" stroke="#F5FBF8" strokeWidth="0.7" opacity="0.48" data-race-building-detail="window-reflection" />
      <path d={`M${x + 1.5} ${y + 2}v${height - 4}M${x + width - 1.5} ${y + 2}v${height - 4}`} stroke="#E7CFC0" strokeWidth="1.2" opacity="0.58" data-race-building-detail="curtains" />
      <path d={`M${x - 2} ${y + height + 2}h${width + 4}`} stroke="#DED3BE" strokeWidth="2" />
      {shutter ? (
        <>
          <rect x={x - 7} y={y} width="5" height={height} fill={shutter} stroke="#3C443F" strokeWidth="0.55" />
          <rect x={x + width + 2} y={y} width="5" height={height} fill={shutter} stroke="#3C443F" strokeWidth="0.55" />
          <path d={`M${x - 6} ${y + 5}h3m-3 5h3m-3 5h3m${width + 8}-10h3m-3 5h3m-3 5h3`} stroke="#DAD5C6" strokeWidth="0.42" opacity="0.62" />
        </>
      ) : null}
    </g>
  );
}

function FacadePatina({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  return (
    <g data-race-building-texture="facade-patina" opacity="0.42">
      <path d={`M${x} ${y + 3}h${width}v${height - 3}h-9L${x} ${y + 10}Z`} fill="#372922" opacity="0.5" />
      <path
        d={`M${x + width * 0.11} ${y + 8}q${width * 0.04} ${height * 0.22} 0 ${height * 0.46}M${x + width * 0.7} ${y + 3}q${-width * 0.035} ${height * 0.2} ${width * 0.01} ${height * 0.42}M${x + width * 0.43} ${y + height * 0.72}l${width * 0.05} ${height * 0.05}-${width * 0.03} ${height * 0.08}`}
        fill="none"
        stroke="#514A3F"
        strokeWidth="0.72"
        strokeLinecap="round"
        opacity="0.62"
      />
      <path
        d={`M${x + 4} ${y + height - 8}q${width * 0.18} -5 ${width * 0.34} 0t${width * 0.34} 0t${width * 0.28} 0`}
        fill="none"
        stroke="#F3E8D2"
        strokeWidth="1.1"
        opacity="0.5"
      />
      <circle cx={x + width * 0.28} cy={y + height * 0.22} r="1.5" fill="#6D685B" opacity="0.38" />
      <circle cx={x + width * 0.82} cy={y + height * 0.58} r="1.2" fill="#FFF7E4" opacity="0.4" />
    </g>
  );
}

function VillageSeamTree({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 199)`} data-race-scenery-seam-zone="neutral">
      <path d="M-3 15C-1 1-4-10 0-28 4-10 1 1 3 15Z" fill="#5A4635" stroke="#3B392F" strokeWidth="0.8" />
      <circle cx="0" cy="-31" r="27" fill="#315E43" />
      <circle cx="-18" cy="-24" r="15" fill="#426F4D" />
      <circle cx="18" cy="-23" r="16" fill="#3A6948" />
      <path d="M-22-35q22-19 44 0M-20-23q20-13 40 0" fill="none" stroke="#84A66D" strokeWidth="1.3" opacity="0.5" />
    </g>
  );
}

function AmbientRoadsideDetails({
  kind,
  stoneworkId,
}: {
  kind: RaceSceneryKind;
  stoneworkId: string;
}) {
  if (kind === "coast") {
    return (
      <g data-race-scenery-detail="coastal-guardrail">
        <path d="M0 218h1000" stroke="#E7ECE9" strokeWidth="3.2" />
        <path d="M0 221h1000" stroke="#4C5E59" strokeWidth="0.8" opacity="0.75" />
        {Array.from({ length: 20 }, (_, index) => (
          <path key={index} d={`M${index * 50 + 25} 216v18`} stroke="#6B7C75" strokeWidth="2.2" />
        ))}
      </g>
    );
  }

  if (kind === "urban") {
    return (
      <g data-race-scenery-detail="urban-street-furniture">
        {Array.from({ length: 8 }, (_, index) => {
          const x = 62.5 + index * 125;
          return (
            <g key={x} transform={`translate(${x} 191)`}>
              <path d="M0 28V-8" stroke="#263C37" strokeWidth="2.2" />
              <path d="M0-8q8-8 16 0" fill="none" stroke="#263C37" strokeWidth="2" />
              <ellipse cx="16" cy="-7" rx="4.5" ry="2.8" fill="#FFE9A6" stroke="#D7DED9" strokeWidth="0.7" />
              <rect x="-5" y="21" width="10" height="7" rx="1.5" fill="#3F5550" />
            </g>
          );
        })}
        <path d="M0 219h1000" stroke="#ECE9E0" strokeWidth="5" />
        <path d="M0 217h1000" stroke="#596A65" strokeWidth="1.1" />
      </g>
    );
  }

  if (kind === "fields") {
    return (
      <g data-race-scenery-detail="field-hedgerow">
        <path d="M0 220h1000" stroke="#5D4632" strokeWidth="1.8" />
        {Array.from({ length: 20 }, (_, index) => (
          <path key={index} d={`M${index * 50 + 25} 207v29`} stroke="#684E34" strokeWidth="2.4" />
        ))}
        <path d="M0 218q64-11 110-5t82 3 74-1 116 1 124-3 85 1 89 1 99-2 123 0 98 5" fill="none" stroke="#426941" strokeWidth="8" opacity="0.9" />
      </g>
    );
  }

  if (kind === "meadow") {
    return (
      <g data-race-scenery-detail="pasture-verge" opacity="0.86">
        {Array.from({ length: 40 }, (_, index) => (
          <path key={index} d={`M${index * 25 + 7} 233q4-18 8 0m-5 0q7-11 12 0`} fill="none" stroke={index % 3 === 0 ? "#6E994F" : "#477A46"} strokeWidth="1.2" />
        ))}
      </g>
    );
  }

  if (kind === "village") {
    return (
      <g data-race-scenery-detail="masonry-boundary">
        <path d="M0 219h1000v17H0Z" fill={`url(#${stoneworkId})`} opacity="0.78" />
        <path d="M0 218q45-4 90 0t90 0 90 0 90 0 90 0 90 0 90 0 90 0 90 0 90 0 100 0" fill="none" stroke="#E2D9C4" strokeWidth="2.5" />
        {Array.from({ length: 8 }, (_, index) => (
          <g key={index} transform={`translate(${62.5 + index * 125} 201)`}>
            <path d="M0 18v-28" stroke="#4E574F" strokeWidth="1.8" />
            <path d="M-5-10h10l-1.5-4h-7Z" fill="#243B35" stroke="#D9E2DD" strokeWidth="0.55" />
            <circle cx="0" cy="-9" r="2.2" fill="#FFE7A3" opacity="0.86" />
          </g>
        ))}
      </g>
    );
  }

  return (
    <g data-race-scenery-detail="woodland-fence" opacity="0.82">
      <path d="M0 218h1000" stroke="#745940" strokeWidth="2.3" />
      <path d="M0 227h1000" stroke="#5D4938" strokeWidth="1.7" />
      {Array.from({ length: 20 }, (_, index) => (
        <path key={index} d={`M${index * 50 + 25} 205v33`} stroke="#624B38" strokeWidth="3" />
      ))}
    </g>
  );
}

function DetailedRoadsideSpectators() {
  const colors = ["#F2C94C", "#F5F0E2", "#D34E56", "#285EA8", "#3B9B6B"];
  return (
    <g data-race-scenery-detail="scaled-spectators">
      {Array.from({ length: 12 }, (_, index) => {
        const x = 65 + index * 78;
        const y = 208 + (index % 3) * 2;
        const skin = index % 4 === 0 ? "#6F4432" : index % 3 === 0 ? "#A86E50" : "#D5A17D";
        return (
          <g key={x} transform={`translate(${x} ${y}) scale(${0.48 + (index % 2) * 0.06})`}>
            <ellipse cy="-17" rx="5" ry="5.8" fill={skin} stroke="#4B342B" strokeWidth="0.7" />
            <path d="M-6-11h12l4 19h-20Z" fill={colors[index % colors.length]} stroke="#203A32" strokeWidth="0.8" />
            <path d={index % 2 ? "M-5-8-14-18m19 10 11-11" : "M-5-8-14 1m19-9 13 5"} stroke={skin} strokeWidth="3" strokeLinecap="round" />
            <path d="M-5 8-7 21M5 8 7 21" stroke="#23352F" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        );
      })}
    </g>
  );
}

function UrbanDetails({ windowsId }: { windowsId: string }) {
  const silhouettes = [
    { x: 55, y: 82, width: 96, height: 112, facade: "#A77F67", trim: "#E7D4B8" },
    { x: 142, y: 58, width: 72, height: 136, facade: "#7E9692", trim: "#DCE7E1" },
    { x: 353, y: 75, width: 105, height: 119, facade: "#B69769", trim: "#F1DFC0" },
    { x: 585, y: 43, width: 122, height: 151, facade: "#778B87", trim: "#D6E1DC" },
    { x: 825, y: 71, width: 102, height: 123, facade: "#9E7265", trim: "#E9D2C8" },
  ];
  return (
    <>
      <path d="M0 193H1000V219H0Z" fill="#879385" />
      <path d="M0 207H1000" stroke="#C9CCBC" strokeWidth="7" />
      <g data-race-biotope-detail="urban-facade-depth">
        {silhouettes.map(({ x, y, width, height, facade, trim }, index) => {
          const columns = Math.floor((width - 10) / 18);
          const floors = Math.floor((height - 29) / 17);
          const windowInset = (width - columns * 18) / 2;
          const storefrontY = height - 25;
          const awning = ["#B14738", "#23634F", "#2C7778", "#CD9A35", "#A74F36"][index];
          return (
            <g key={x} transform={`translate(${x} ${y})`} data-race-urban-building={index + 1}>
              <path d={`M0 ${height}h${width + 19}l24 7H14Z`} fill="#2D4540" opacity="0.35" />
              <path d={`M${width} 0l20 9V${height}h-20Z`} fill={facade} />
              <path d={`M${width} 0l20 9V${height}h-20Z`} fill="#123933" opacity="0.49" />
              <path d={`M${width + 5} 14l10 4v${height - 47}l-10-2Z`} fill="#254443" opacity="0.6" />
              <path d={`M${width} 1l21 8M${width} ${storefrontY}h20`} stroke="#CED7C9" strokeWidth="2" opacity="0.72" />
              <rect width={width} height={height} fill={facade} stroke="#415B52" strokeWidth="0.8" />
              <path d={`M1 0h${width - 1}v8H6v${height - 8}H1Z`} fill={trim} />
              <path d={`M5 8h${width - 5}v${storefrontY - 8}H${width - 7}L5 16Z`} fill="#385450" opacity="0.22" />
              <rect
                transform={`translate(${windowInset} ${storefrontY - floors * 17})`}
                width={columns * 18}
                height={floors * 17}
                fill={`url(#${windowsId})`}
              />
              <path d={`M-3 1h${width + 6}M4 8h${width - 4}M1 ${storefrontY - 1}h${width}`} stroke={trim} strokeWidth="2" />
              <g transform={`translate(4 ${storefrontY})`} data-race-biotope-detail="urban-shopfronts">
                <rect width={width - 8} height="25" fill="#273C38" />
                <rect x="4" y="6" width={(width - 25) / 2} height="15" fill="#78A8A6" stroke="#E6EEE9" strokeWidth="0.7" />
                <rect x={width / 2} y="6" width={(width - 25) / 2} height="15" fill="#B9D2CE" stroke="#E6EEE9" strokeWidth="0.7" />
                <path d={`M4 6h20L9 21H4ZM${width / 2} 7h15l-15 13Z`} fill="#E0F5F1" opacity="0.48" />
                <path d={`M0 0h${width - 8}l4 7H-4Z`} fill={awning} stroke="#F0DFB5" strokeWidth="0.6" />
                <path d={`M0 4h${width - 8}`} stroke="#FAEDCC" strokeWidth="6" strokeDasharray="5 8" />
              </g>
              <g data-race-biotope-detail="urban-rooftop-equipment">
                <path d="M13 0v-10h18v10m-9-10v-6" fill="#536B65" stroke="#2E4540" />
                <path d="M15-7h14m-14 3h14" stroke="#BACDC2" strokeWidth="1.5" />
                {index % 2 === 0 ? (
                  <path d={`M${width - 18} 0v-19m-9 5h18m-15 4h12`} stroke="#263C37" strokeWidth="1.25" />
                ) : null}
              </g>
            </g>
          );
        })}
      </g>
      <g data-race-biotope-detail="urban-boulevard">
        {[30, 267, 327, 509, 759, 794, 962].map((x) => (
          <FineDeciduousTree x={x} y={204} scale={0.43 + (x % 18) / 70} key={x} />
        ))}
      </g>
      <path d="M0 211H1000" stroke="#E2E7E4" strokeWidth="2.2" opacity="0.75" />
      <g data-race-biotope-detail="urban-street-signage">
      {Array.from({ length: 10 }, (_, index) => (
        <g key={index} transform={`translate(${50 + index * 100} 193)`}>
          <path d="M0 0v23" stroke="#2A433D" strokeWidth="1.5" />
          <rect x="-7" y="-8" width="14" height="9" rx="1.5" fill={index % 2 ? "#2B6F5A" : "#B54840"} stroke="#FFFDF4" strokeWidth="0.8" />
        </g>
      ))}
      </g>
      <g data-race-biotope-detail="urban-planters">
        {[268, 508, 757].map((x, index) => (
          <g key={x} transform={`translate(${x} 202)`}>
            <path d="M-10 4h20l-3 13H-7Z" fill="#73584A" stroke="#C5B7A5" strokeWidth="0.8" />
            <path d="M0 3v-18m0 8-9-8m9 3 10-9" stroke="#4F6F4C" strokeWidth="2" strokeLinecap="round" />
            <circle cx="-8" cy="-15" r={index === 1 ? 7 : 6} fill="#5D8B5A" />
            <circle cx="7" cy="-18" r={index === 1 ? 8 : 6.5} fill="#4E7C52" />
          </g>
        ))}
      </g>
    </>
  );
}

function FineConifer({
  x,
  y,
  scale,
}: {
  x: number;
  y: number;
  scale: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 0v-82" stroke="#4F4335" strokeWidth="5" />
      <path d="M0-108-11-83l5-1-12 22 8-2-14 19 9-2-16 22 16-3-7 11 15-3 7 4 12-4 15 3-6-9 11 2-17-24 10 5-16-23 8 2-11-19 6 1Z" fill="#163F38" />
      <path d="M0-108-11-83l5-1-12 22 8-2-14 19 9-2-16 22 14-3-5 9 17-11 10 1-7-15 7-2-6-14 6 1-6-20Z" fill="#386E51" />
      <path d="M-19-39-3-47m-10-12 12-8m-23 39 15-7" stroke="#82A068" strokeWidth="2" opacity="0.82" />
    </g>
  );
}

function FineDeciduousTree({
  x,
  y,
  scale,
}: {
  x: number;
  y: number;
  scale: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-21 0q21-5 82-2l16 3-44 4Z" fill="#294528" opacity="0.37" />
      <path d="M0 0v-64m0 32-19-18m19 14 23-22" stroke="#5B4830" strokeWidth="6" strokeLinecap="round" />
      <path d="M-34-49q-18-15-6-30-2-15 19-20 11-27 37-8 22-4 21 20 17 6 12 26-9 23-30 17-21 16-37 0Z" fill="#24553D" />
      <path d="M-42-66q-11-17 8-28l13-5q12-25 37-8 14-2 21 18l-15-4q-5 14-18 15 2 14-20 14l-2 13Z" fill="#4B804D" />
      <path d="M-32-82q-6-12 7-14 6-16 26-14l12 6q-18-1-20 11-12-5-25 11Zm35 11q4-6 11-6 9-5 18 2-20 0-29 4Z" fill="#96B96A" />
    </g>
  );
}
