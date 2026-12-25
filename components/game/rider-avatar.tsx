import { useId, type ReactNode } from "react";

import {
  createRiderAvatarDesign,
  getRiderAvatarFeatureLayout,
  type RiderAvatarDesign,
  type RiderAvatarFeatureLayout,
} from "@/lib/rider-avatar";
import {
  FREE_AGENT_RIDER_JERSEY,
  type RiderJerseyAppearance,
} from "@/lib/rider-jersey";
import {
  getRiderChampionshipBorderBackground,
  type RiderChampionshipBorder,
} from "@/lib/game/rider-championship-border";
import { QUADRENNIAL_CHAMPION_JERSEY } from "@/lib/game/quadrennial-games";
import { SvgCountryFlag } from "./svg-country-flag";
import { ContinentalChampionPattern } from "./continental-champion-pattern";
import { NATIONAL_JERSEY_SHIRT_PATH, NationalJerseyDesignArtwork } from "./national-jersey-design-artwork";

type RiderAvatarProps = {
  profileKey: string | null | undefined;
  seed: bigint | number | string | null | undefined;
  riderId?: string;
  age?: number;
  jersey?: RiderJerseyAppearance | null;
  label?: string;
  className?: string;
  renderMode?: "detailed" | "compact";
  championshipBorder?: RiderChampionshipBorder | null;
  /** Gazette kit portraits keep the complete shirt below the usual face. */
  presentation?: "avatar" | "jersey";
};

export function RiderAvatar({
  profileKey,
  seed,
  riderId = "rider",
  age = 25,
  jersey = FREE_AGENT_RIDER_JERSEY,
  label = "Portrait généré du coureur",
  className = "h-12 w-12",
  renderMode = "detailed",
  championshipBorder = null,
  presentation = "avatar",
}: RiderAvatarProps) {
  const rawId = useId();
  const svgId = rawId.replace(/:/g, "");
  const design = createRiderAvatarDesign({
    profileKey,
    seed,
    fallbackKey: riderId,
    age,
  });
  const resolvedJersey = jersey ?? FREE_AGENT_RIDER_JERSEY;

  if (renderMode === "compact") {
    return (
      <CompactRiderAvatar
        design={design}
        jersey={resolvedJersey}
        label={label}
        className={className}
        championshipBorder={championshipBorder}
      />
    );
  }

  const { artwork, fullJersey } = renderDetailedRiderAvatarArtwork({
    design, resolvedJersey, svgId, label, presentation, bordered: !!championshipBorder,
  });

  return (
    <span
      data-championship-border={championshipBorder?.kind}
      title={championshipBorder?.label}
      className={[
        fullJersey
          ? "relative inline-flex shrink-0 overflow-hidden rounded-xl [contain:paint]"
          : "relative inline-flex shrink-0 overflow-hidden rounded-full border border-[#315B3E]/20 bg-white shadow-sm [contain:paint]",
        className,
      ].join(" ")}
      style={getChampionshipBorderStyle(championshipBorder)}
    >
      {artwork}
    </span>
  );
}

/** Standalone artwork for server-rendered portraits, using the profile framing. */
export function createRiderAvatarArtwork({
  profileKey, seed, riderId, age, size, jersey,
}: Pick<RiderAvatarProps, "profileKey" | "seed" | "riderId" | "age"> & {
  size: number;
  jersey: RiderJerseyAppearance;
}) {
  return renderDetailedRiderAvatarArtwork({
    design: createRiderAvatarDesign({ profileKey, seed, fallbackKey: riderId, age }),
    resolvedJersey: jersey,
    svgId: "rider-portrait",
    presentation: "avatar",
    size,
  }).artwork;
}

function renderDetailedRiderAvatarArtwork({
  design, resolvedJersey, svgId, label, presentation, bordered, size,
}: {
  design: RiderAvatarDesign;
  resolvedJersey: RiderJerseyAppearance;
  svgId: string;
  label?: string;
  presentation: RiderAvatarProps["presentation"];
  bordered?: boolean;
  size?: number;
}) {
  const shoulderClipId = `rider-shoulders-${svgId}`;
  const { countryCode, nationalDesign } = resolvedJersey;
  const hasNationalDesign = !!nationalDesign && !!countryCode
    && (resolvedJersey.status === "national-team" || resolvedJersey.status === "national-champion");
  const fullJersey = presentation === "jersey" && hasNationalDesign;
  const centerX = 48;
  const shouldersPath =
    "M 1 96 C 3 82, 14 76, 34 71 L 39 69 H 57 L 62 71 C 82 76, 93 82, 95 96 Z";

  return { fullJersey, artwork: (
      <svg
        aria-label={label}
        role="img"
        viewBox={fullJersey ? "0 0 96 178" : "0 0 96 96"}
        width={size}
        height={size}
        data-rider-presentation={fullJersey ? "full-jersey" : undefined}
        className="block h-full w-full overflow-hidden"
        style={bordered ? { borderRadius: "inherit" } : undefined}
      >
        <defs>
          <clipPath id={shoulderClipId}>
            <path d={shouldersPath} />
          </clipPath>
        </defs>

        <rect width="96" height={fullJersey ? "178" : "96"} fill={design.backgroundColor} />
        <circle cx="18" cy="17" r="15" fill="#FFFFFF" opacity="0.18" />
        <circle cx="84" cy="36" r="21" fill="#315B3E" opacity="0.035" />

        {fullJersey ? (
          <g transform="translate(0 66) scale(0.8)" data-full-jersey-artwork="true">
            <g data-full-jersey-arms="true" strokeLinecap="round" strokeLinejoin="round">
              {[false, true].map(mirrored => (
                <g key={mirrored ? "right" : "left"} transform={mirrored ? "translate(120 0) scale(-1 1)" : undefined}>
                  <path
                    d="M8 44 25 55C24 68 20 78 17 87L21 111C25 113 27 117 25 120C24 122 21 118 20 117L22 130C22.5 134 20.5 136 17.5 136C13.5 136 11 134 10.5 130L8 113 4 90C1 81 3 68 4 57Z"
                    fill={design.skinTone} stroke={design.skinShadow} strokeWidth="0.8"
                  />
                  <path d="M20 62C18 74 14 82 14 89L18 112 19 129" fill="none" stroke={design.skinShadow} strokeWidth="2.2" opacity="0.16" />
                  <path d="M6 70C5 77 5 83 7 88L11 110" fill="none" stroke={design.skinHighlight} strokeWidth="0.9" opacity="0.5" />
                  <path d="M8 88Q11 86 14 88M13 128 13.8 133M16 128 16.8 134M20 117 19 113" fill="none" stroke={design.skinShadow} strokeWidth="0.65" opacity="0.55" />
                </g>
              ))}
            </g>
            <defs><clipPath id={`${shoulderClipId}-full`}><path d={NATIONAL_JERSEY_SHIRT_PATH} /></clipPath></defs>
            <g clipPath={`url(#${shoulderClipId}-full)`}>
              <NationalJerseyDesignArtwork countryCode={countryCode} design={nationalDesign} idPrefix={`${shoulderClipId}-full-design`} />
            </g>
            <path d={NATIONAL_JERSEY_SHIRT_PATH} fill="none" stroke="#213B36" strokeWidth="1.5" strokeLinejoin="round" />
          </g>
        ) : <>
        <path d={shouldersPath} fill={resolvedJersey.primaryColor} />
        {resolvedJersey.status === "quadrennial-champion" ? (
          <QuadrennialChampionAvatarPattern clipPathId={shoulderClipId} />
        ) : resolvedJersey.status === "world-champion" ? (
          <WorldChampionAvatarPattern clipPathId={shoulderClipId} />
        ) : resolvedJersey.status === "continental-champion" &&
          resolvedJersey.continentCode ? (
          <ContinentalChampionPattern
            continentCode={resolvedJersey.continentCode}
            clipPathId={shoulderClipId}
            width={96}
            height={96}
          />
        ) : hasNationalDesign ? (
          <g clipPath={`url(#${shoulderClipId})`}>
            <svg
              data-avatar-jersey-viewport="upper-body"
              x="0"
              y="64"
              width="96"
              height="34"
              viewBox="0 6 120 42.5"
              preserveAspectRatio="xMidYMid meet"
              overflow="hidden"
            >
              <NationalJerseyDesignArtwork
                countryCode={countryCode}
                design={nationalDesign}
                idPrefix={`avatar-national-${svgId}`}
              />
            </svg>
          </g>
        ) : (resolvedJersey.status === "national-champion" ||
            resolvedJersey.status === "national-team") &&
          resolvedJersey.countryCode ? (
          <NationalChampionFlagPattern
            countryCode={resolvedJersey.countryCode}
            clipPathId={shoulderClipId}
          />
        ) : (
          <>
            {renderJerseyPattern({ jersey: resolvedJersey, clipPathId: shoulderClipId })}
            {resolvedJersey.status === "sponsored" &&
            resolvedJersey.imagePath ? (
              renderSponsorJerseyArtwork({ imagePath: resolvedJersey.imagePath, clipPathId: shoulderClipId })
            ) : null}
          </>
        )}

        </>}

        <path
          d={`M ${centerX - design.neckWidth / 2} 60 L ${centerX - design.neckWidth / 2 - 0.8} 75 Q 48 82 ${centerX + design.neckWidth / 2 + 0.8} 75 L ${centerX + design.neckWidth / 2} 60 Z`}
          fill={design.skinShadow}
        />
        <path
          d={`M ${centerX - design.neckWidth / 2 + 1.5} 60 L ${centerX - design.neckWidth / 2 + 1.2} 73 Q 48 78 ${centerX + design.neckWidth / 2 - 1.2} 73 L ${centerX + design.neckWidth / 2 - 1.5} 60 Z`}
          fill={design.skinTone}
        />

        {!hasNationalDesign && resolvedJersey.status !== "quadrennial-champion" && (resolvedJersey.status !== "sponsored" || !resolvedJersey.imagePath) ? (
          <>
            <path
              d="M 37 70 Q 48 79 59 70 L 62 73 Q 48 86 34 73 Z"
              fill={resolvedJersey.secondaryColor}
            />
            <path
              d="M 39 70 Q 48 77 57 70"
              fill="none"
              stroke={resolvedJersey.accentColor}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </>
        ) : null}

        {renderRiderAvatarFace(design)}
      </svg>
  ) };
}

/** Face only, centred on x=48 in the original 96-unit portrait. */
export function RiderAvatarFace({ design }: { design: RiderAvatarDesign }) {
  return renderRiderAvatarFace(design);
}

// Quiz portraits need plain SVG nodes and fragments, without nested React components.
function renderRiderAvatarFace(design: RiderAvatarDesign) {
  const featureLayout = getRiderAvatarFeatureLayout(design);

  const centerX = 48;
  const faceTop = 20;
  const faceBottom = featureLayout.faceBottom;
  const foreheadHalfWidth = design.foreheadWidth / 2;
  const cheekboneHalfWidth = design.cheekboneWidth / 2;
  const jawHalfWidth = design.jawWidth / 2;
  const chinHalfWidth = design.chinWidth / 2;
  const leftEyeX = centerX - design.eyeSpacing / 2;
  const rightEyeX = centerX + design.eyeSpacing / 2;
  const leftEyeY = design.eyeY - design.eyeAsymmetry;
  const rightEyeY = design.eyeY + design.eyeAsymmetry;
  const earY = design.eyeY + 5.5;
  const facePath = [
    `M ${centerX - foreheadHalfWidth} ${faceTop + 7}`,
    `C ${centerX - foreheadHalfWidth - 1.2} ${faceTop + 17}, ${centerX - cheekboneHalfWidth - 0.8} ${faceTop + 25}, ${centerX - cheekboneHalfWidth} ${faceTop + 30}`,
    `C ${centerX - cheekboneHalfWidth + 0.7} ${faceTop + 39}, ${centerX - jawHalfWidth - 1} ${faceBottom - 7}, ${centerX - chinHalfWidth} ${faceBottom - 1.5}`,
    `Q ${centerX} ${faceBottom + 3}, ${centerX + chinHalfWidth} ${faceBottom - 1.5}`,
    `C ${centerX + jawHalfWidth + 1} ${faceBottom - 7}, ${centerX + cheekboneHalfWidth - 0.7} ${faceTop + 39}, ${centerX + cheekboneHalfWidth} ${faceTop + 30}`,
    `C ${centerX + cheekboneHalfWidth + 0.8} ${faceTop + 25}, ${centerX + foreheadHalfWidth + 1.2} ${faceTop + 17}, ${centerX + foreheadHalfWidth} ${faceTop + 7}`,
    `Q ${centerX} ${faceTop - 3}, ${centerX - foreheadHalfWidth} ${faceTop + 7} Z`,
  ].join(" ");

  return (
    <>
      {renderEars({ design, centerX, y: earY })}

      <path
        d={facePath}
        fill={design.skinTone}
        stroke={design.skinShadow}
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path
        d={`M ${centerX - cheekboneHalfWidth + 1.5} ${faceTop + 31} Q ${centerX - jawHalfWidth} ${faceBottom - 5} ${centerX - chinHalfWidth} ${faceBottom - 1.2}`}
        fill="none"
        stroke={design.skinHighlight}
        strokeWidth="0.9"
        opacity="0.34"
      />
      <path
        d={`M ${centerX + cheekboneHalfWidth - 1.5} ${faceTop + 31} Q ${centerX + jawHalfWidth} ${faceBottom - 5} ${centerX + chinHalfWidth} ${faceBottom - 1.2}`}
        fill="none"
        stroke={design.skinShadow}
        strokeWidth="0.8"
        opacity="0.25"
      />

      {renderHair({ design, faceTop })}
      {renderBrows({ design, leftEyeX, rightEyeX })}
      {renderEye({ design, x: leftEyeX, y: leftEyeY, direction: -1 })}
      {renderEye({ design, x: rightEyeX, y: rightEyeY, direction: 1 })}
      {renderNose({ design, layout: featureLayout })}
      {renderFaceMarks({ design })}
      {renderFacialHair({ design, faceBottom })}
      {renderMouth({ design, layout: featureLayout })}
      {renderAgingDetails({ design, faceBottom })}
    </>
  );
}

function getChampionshipBorderStyle(
  championshipBorder: RiderChampionshipBorder | null,
) {
  if (!championshipBorder) return undefined;
  return {
    background: getRiderChampionshipBorderBackground(championshipBorder),
    borderColor: "transparent",
    boxShadow:
      "0 0 0 1px rgba(255,255,255,0.7), 0 4px 14px rgba(8,42,42,0.18)",
    padding: "3px",
  };
}

function CompactRiderAvatar({
  design,
  jersey,
  label,
  className,
  championshipBorder,
}: {
  design: RiderAvatarDesign;
  jersey: RiderJerseyAppearance;
  label: string;
  className: string;
  championshipBorder: RiderChampionshipBorder | null;
}) {
  const compactJerseyId = `compact-national-${useId().replace(/:/g, "")}`;
  const hasNationalDesign = (jersey.status === "national-champion" || jersey.status === "national-team") && jersey.countryCode && jersey.nationalDesign;
  const faceRadiusX = Math.max(18, Math.min(25, design.faceWidth / 2));
  const faceRadiusY = Math.max(23, Math.min(29, design.faceHeight / 2));
  const eyeDistance = Math.max(7, Math.min(11, design.eyeSpacing / 2));
  const hasVisibleHair =
    design.hairStyle !== "shaved" && design.hairStyle !== "bald";

  return (
    <span
      data-avatar-render-mode="compact"
      data-championship-border={championshipBorder?.kind}
      title={championshipBorder?.label}
      className={[
        "relative inline-flex shrink-0 overflow-hidden rounded-full border border-[#315B3E]/20 bg-white shadow-sm [contain:strict]",
        className,
      ].join(" ")}
      style={getChampionshipBorderStyle(championshipBorder)}
    >
      <svg
        aria-label={label}
        role="img"
        viewBox="0 0 96 96"
        className="block h-full w-full overflow-hidden"
        style={championshipBorder ? { borderRadius: "inherit" } : undefined}
      >
        <rect width="96" height="96" fill={design.backgroundColor} />
        <circle cx="18" cy="17" r="15" fill="#FFFFFF" opacity="0.16" />
        <path
          d="M 1 96 C 4 81, 20 73, 39 70 H 57 C 76 73, 92 81, 95 96 Z"
          fill={jersey.primaryColor}
        />
        <defs><clipPath id={compactJerseyId}><path d="M 1 96 C 4 81, 20 73, 39 70 H 57 C 76 73, 92 81, 95 96 Z" /></clipPath></defs>
        {jersey.status === "quadrennial-champion" ? (
          <>
            <QuadrennialChampionAvatarPattern clipPathId={compactJerseyId} />
          </>
        ) : jersey.status === "world-champion" ? (
          <WorldChampionAvatarPattern clipPathId={compactJerseyId} />
        ) : jersey.status === "continental-champion" && jersey.continentCode ? (
          <ContinentalChampionPattern continentCode={jersey.continentCode} clipPathId={compactJerseyId} width={96} height={96} />
        ) : hasNationalDesign ? (
          <>
            <g clipPath={`url(#${compactJerseyId})`}>
              <svg data-avatar-jersey-viewport="upper-body" x="0" y="64" width="96" height="34"
                viewBox="0 6 120 42.5" preserveAspectRatio="xMidYMid meet" overflow="hidden">
                <NationalJerseyDesignArtwork countryCode={jersey.countryCode!} design={jersey.nationalDesign!} idPrefix={`${compactJerseyId}-design`} />
              </svg>
            </g>
          </>
        ) : (jersey.status === "national-champion" || jersey.status === "national-team") && jersey.countryCode ? (
          <NationalChampionFlagPattern countryCode={jersey.countryCode} clipPathId={compactJerseyId} />
        ) : <>
        <path
          d="M 17 88 Q 48 78 79 88"
          fill="none"
          stroke={jersey.secondaryColor}
          strokeWidth="7"
        />
        <path
          d="M 29 91 Q 48 84 67 91"
          fill="none"
          stroke={jersey.accentColor}
          strokeWidth="2.5"
        />
        </>}
        <path d="M 40 59 H 56 L 58 75 Q 48 81 38 75 Z" fill={design.skinShadow} />
        <ellipse cx="25" cy="46" rx="3.2" ry="7" fill={design.skinShadow} />
        <ellipse cx="71" cy="46" rx="3.2" ry="7" fill={design.skinShadow} />
        <ellipse
          cx="48"
          cy="43"
          rx={faceRadiusX}
          ry={faceRadiusY}
          fill={design.skinTone}
        />
        {hasVisibleHair ? (
          <path
            d={`M ${48 - faceRadiusX + 1} 35 Q 31 12 48 13 Q 66 12 ${48 + faceRadiusX - 1} 35 Q 61 25 48 25 Q 35 25 ${48 - faceRadiusX + 1} 35 Z`}
            fill={design.hairColor}
          />
        ) : null}
        <path
          d={`M ${48 - eyeDistance - 4} 41 Q ${48 - eyeDistance} 38 ${48 - eyeDistance + 4} 41 M ${48 + eyeDistance - 4} 41 Q ${48 + eyeDistance} 38 ${48 + eyeDistance + 4} 41`}
          fill="none"
          stroke={design.hairColor}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx={48 - eyeDistance} cy="45" r="1.8" fill={design.eyeColor} />
        <circle cx={48 + eyeDistance} cy="45" r="1.8" fill={design.rightEyeColor} />
        <path
          d="M 48 47 L 46.5 55 Q 48 56.5 50.5 55"
          fill="none"
          stroke={design.skinShadow}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d={`M ${48 - design.mouthWidth / 3} ${61 + design.mouthYOffset / 2} Q 48 ${63 + design.mouthCurve / 3} ${48 + design.mouthWidth / 3} ${61 + design.mouthYOffset / 2}`}
          fill="none"
          stroke="#6F3D36"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <CompactAgingDetails design={design} />
      </svg>
    </span>
  );
}

function renderAgingDetails({
  design,
  faceBottom,
}: {
  design: RiderAvatarDesign;
  faceBottom: number;
}) {
  if (design.agingStage === "adult") return null;

  const isWhite = design.agingStage === "white";
  const isLich = design.agingStage === "lich";
  const wrinkleStroke = isLich ? "#426C68" : design.skinShadow;

  return (
    <g data-avatar-aging-stage={design.agingStage}>
      <g
        fill="none"
        stroke={design.hairHighlight}
        strokeLinecap="round"
        opacity={isLich ? 0.92 : isWhite ? 0.76 : 0.58}
      >
        <path d="M 34 27 Q 38 19 42 17" strokeWidth="1.15" />
        <path d="M 43 24 Q 47 17 50 16" strokeWidth="0.9" />
        <path d="M 52 23 Q 56 18 61 22" strokeWidth="1.05" />
        {isWhite || isLich ? (
          <>
            <path d="M 30 31 Q 33 23 37 20" strokeWidth="0.75" />
            <path d="M 57 27 Q 62 22 65 30" strokeWidth="0.8" />
          </>
        ) : null}
      </g>

      <g
        fill="none"
        stroke={wrinkleStroke}
        strokeWidth={isLich ? 0.8 : 0.58}
        strokeLinecap="round"
        opacity={design.ageLineOpacity}
      >
        <path d="M 35 47 q 3.5 1.5 7 0" />
        <path d="M 54 47 q 3.5 1.5 7 0" />
        <path d="M 38 35 q 4 -1 8 0" />
        <path d="M 50 35 q 4 -1 8 0" />
        <path d={`M 40 ${faceBottom - 7} q 8 2.8 16 0`} />
        {isWhite || isLich ? (
          <>
            <path d="M 39 30 q 9 -2 18 0" />
            <path d="M 40 32 q 8 -1.6 16 0" />
            <path d="M 33 44 l -3 -1 M 33 46 l -3 0.5" />
            <path d="M 63 44 l 3 -1 M 63 46 l 3 0.5" />
            <path d={`M 37 ${faceBottom - 12} q -1 5 1 8`} />
            <path d={`M 59 ${faceBottom - 12} q 1 5 -1 8`} />
          </>
        ) : null}
      </g>

      {isLich ? (
        <>
          <g fill="#315B57" opacity="0.3">
            <ellipse cx="38.5" cy="45" rx="6.1" ry="4.6" />
            <ellipse cx="57.5" cy="45" rx="6.1" ry="4.6" />
            <path d={`M 34 ${faceBottom - 15} Q 38 ${faceBottom - 5} 43 ${faceBottom - 3} Q 38 ${faceBottom - 5} 34 ${faceBottom - 15} Z`} />
            <path d={`M 62 ${faceBottom - 15} Q 58 ${faceBottom - 5} 53 ${faceBottom - 3} Q 58 ${faceBottom - 5} 62 ${faceBottom - 15} Z`} />
          </g>
          <g fill="#A9FFF4" opacity="0.92">
            <circle cx="38.5" cy="45" r="1.45" />
            <circle cx="57.5" cy="45" r="1.45" />
          </g>
          <path
            d="M 47 51 l -2 5 3 1 3 -1 -2 -5"
            fill="#315B57"
            opacity="0.38"
          />
          <g
            fill="none"
            stroke="#527C77"
            strokeWidth="0.72"
            strokeLinecap="round"
            opacity="0.72"
          >
            <path d="M 32 39 l 3 -3 -1 -4" />
            <path d="M 64 39 l -3 -3 1 -4" />
            <path d="M 45 28 l 2 3 -1 3" />
            <path d={`M 46 ${faceBottom - 4} v 3 M 50 ${faceBottom - 4} v 3`} />
          </g>
        </>
      ) : null}
    </g>
  );
}

function CompactAgingDetails({ design }: { design: RiderAvatarDesign }) {
  if (design.agingStage === "adult") return null;

  const isWhite = design.agingStage === "white";
  const isLich = design.agingStage === "lich";

  return (
    <g data-avatar-aging-stage={design.agingStage}>
      <g
        fill="none"
        stroke={design.skinShadow}
        strokeWidth={isLich ? 1 : 0.65}
        strokeLinecap="round"
        opacity={design.ageLineOpacity}
      >
        <path d="M 34 50 q 4 2 8 0 M 54 50 q 4 2 8 0" />
        <path d="M 41 65 q 7 2 14 0" />
        {isWhite || isLich ? <path d="M 39 35 q 9 -2 18 0" /> : null}
      </g>
      {isLich ? (
        <>
          <g fill="#315B57" opacity="0.35">
            <ellipse cx="37" cy="45" rx="5" ry="4" />
            <ellipse cx="59" cy="45" rx="5" ry="4" />
          </g>
          <g fill="#A9FFF4">
            <circle cx="37" cy="45" r="1.2" />
            <circle cx="59" cy="45" r="1.2" />
          </g>
          <path d="M 48 50 l -2 6 2 1 2 -1Z" fill="#315B57" opacity="0.42" />
        </>
      ) : null}
    </g>
  );
}

function NationalChampionFlagPattern({
  countryCode,
  clipPathId,
}: {
  countryCode: string;
  clipPathId: string;
}) {
  return (
    <g clipPath={`url(#${clipPathId})`}>
      {/* Use the same flag plane as the full 260 × 300 champion jersey.
          Only its upper body is visible; never fit the whole flag to the bust. */}
      <svg
        data-avatar-jersey-viewport="upper-body"
        x="0"
        y="64"
        width={96}
        height={34}
        viewBox={`0 36 260 ${260 * 34 / 96}`}
        preserveAspectRatio="xMidYMid meet"
        overflow="hidden"
      >
        <SvgCountryFlag countryCode={countryCode} x="0" y="0" width={260} height={300} />
      </svg>
      <path d="M0 66h96v8c-24 5-72 5-96 0Z" fill="#FFFFFF" opacity="0.1" />
    </g>
  );
}
function WorldChampionAvatarPattern({ clipPathId }: { clipPathId: string }) {
  const colors = ["#2166B1", "#E32636", "#111111", "#F2C94C", "#16834A"];

  return (
    <g clipPath={`url(#${clipPathId})`}>
      {colors.map((color, index) => (
        <rect
          key={color}
          x="0"
          y={68 + index * 5}
          width="96"
          height="5"
          fill={color}
        />
      ))}
    </g>
  );
}

function QuadrennialChampionAvatarPattern({ clipPathId }: { clipPathId: string }) {
  return <g clipPath={`url(#${clipPathId})`}>
    {/* Crop the upper chest at its natural ratio; never squeeze the complete jersey into the bust. */}
    <svg data-avatar-jersey-viewport="upper-body" data-quadrennial-avatar-jersey x="0" y="64" width="96" height="34"
      viewBox="0 120 900 318.75" preserveAspectRatio="xMidYMid meet" overflow="hidden">
      <image href={QUADRENNIAL_CHAMPION_JERSEY} x="0" y="0" width="900" height="902" preserveAspectRatio="xMidYMid meet" />
    </svg>
  </g>;
}

function renderSponsorJerseyArtwork({
  imagePath,
  clipPathId,
}: {
  imagePath: string;
  clipPathId: string;
}) {
  return (
    <g clipPath={`url(#${clipPathId})`}>
      <image
        data-avatar-jersey-viewport="upper-body"
        data-sponsor-jersey-artwork="true"
        href={imagePath}
        x="0"
        y="58.24"
        width="96"
        height="120"
        preserveAspectRatio="xMidYMid meet"
      />
      <path
        d="M2 94C8 80 20 75 35 71M94 94C88 80 76 75 61 71"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.2"
        opacity="0.1"
      />
    </g>
  );
}

function renderJerseyPattern({
  jersey,
  clipPathId,
}: {
  jersey: RiderJerseyAppearance;
  clipPathId: string;
}) {
  return (
    <g clipPath={`url(#${clipPathId})`}>
      {jersey.pattern === "center" ? (
        <>
          <rect
            x="40"
            y="67"
            width="16"
            height="31"
            fill={jersey.secondaryColor}
          />
          <rect x="46" y="67" width="4" height="31" fill={jersey.accentColor} />
        </>
      ) : null}

      {jersey.pattern === "diagonal" ? (
        <>
          <path
            d="M 4 97 L 37 68 H 55 L 22 97 Z"
            fill={jersey.secondaryColor}
          />
          <path d="M 21 97 L 55 68 H 62 L 29 97 Z" fill={jersey.accentColor} />
        </>
      ) : null}

      {jersey.pattern === "hoops" ? (
        <>
          <rect
            x="0"
            y="79"
            width="96"
            height="8"
            fill={jersey.secondaryColor}
          />
          <rect x="0" y="82" width="96" height="2" fill={jersey.accentColor} />
        </>
      ) : null}

      {jersey.pattern === "split" ? (
        <>
          <rect
            x="48"
            y="65"
            width="48"
            height="33"
            fill={jersey.secondaryColor}
          />
          <rect
            x="45.5"
            y="65"
            width="5"
            height="33"
            fill={jersey.accentColor}
          />
        </>
      ) : null}

      {jersey.pattern === "vertical" ? (
        <>
          <rect
            x="34"
            y="66"
            width="9"
            height="32"
            fill={jersey.secondaryColor}
          />
          <rect
            x="53"
            y="66"
            width="9"
            height="32"
            fill={jersey.secondaryColor}
          />
          <rect x="46" y="66" width="4" height="32" fill={jersey.accentColor} />
        </>
      ) : null}

      {jersey.pattern === "chevron" ? (
        <>
          <path
            d="M8 76 48 96 88 76v8L48 104 8 84Z"
            fill={jersey.secondaryColor}
          />
          <path
            d="M8 80 48 100 88 80"
            fill="none"
            stroke={jersey.accentColor}
            strokeWidth="3"
          />
        </>
      ) : null}

      {jersey.pattern === "quarters" ? (
        <>
          <rect
            x="0"
            y="64"
            width="48"
            height="17"
            fill={jersey.secondaryColor}
          />
          <rect
            x="48"
            y="81"
            width="48"
            height="17"
            fill={jersey.secondaryColor}
          />
          <path
            d="M48 64v34M0 81h96"
            stroke={jersey.accentColor}
            strokeWidth="3"
          />
        </>
      ) : null}

      {jersey.pattern === "cross" ? (
        <>
          <rect
            x="38"
            y="64"
            width="13"
            height="34"
            fill={jersey.secondaryColor}
          />
          <rect
            x="0"
            y="78"
            width="96"
            height="12"
            fill={jersey.secondaryColor}
          />
          <path
            d="M44.5 64v34M0 84h96"
            stroke={jersey.accentColor}
            strokeWidth="4"
          />
        </>
      ) : null}

      {jersey.pattern === "shoulders" ? (
        <>
          <path
            d="M0 64h96v17c-20 7-32 8-48 8s-28-1-48-8Z"
            fill={jersey.secondaryColor}
          />
          <path
            d="M0 80c20 7 32 8 48 8s28-1 48-8"
            fill="none"
            stroke={jersey.accentColor}
            strokeWidth="3"
          />
        </>
      ) : null}

      {jersey.pattern === "checkerboard" ? (
        <>
          {[0, 1, 2].flatMap((row) =>
            [0, 1, 2, 3].map((column) =>
              (row + column) % 2 === 0 ? (
                <rect
                  key={`${row}-${column}`}
                  x={24 + column * 12}
                  y={67 + row * 10}
                  width="12"
                  height="10"
                  fill={jersey.secondaryColor}
                />
              ) : null,
            ),
          )}
          <path
            d="M24 67h48v30H24Z"
            fill="none"
            stroke={jersey.accentColor}
            strokeWidth="2"
          />
        </>
      ) : null}

      {jersey.pattern === "wave" ? (
        <>
          <path
            d="M0 76c20-13 32 13 49 0s30 13 47 0v17c-17 13-30-13-47 0S20 80 0 93Z"
            fill={jersey.secondaryColor}
          />
          <path
            d="M0 84c20-13 32 13 49 0s30 13 47 0"
            fill="none"
            stroke={jersey.accentColor}
            strokeWidth="3"
          />
        </>
      ) : null}

      {jersey.pattern === "pinstripes" ? (
        <>
          {[24, 34, 44, 54, 64].map((x, index) => (
            <rect
              key={x}
              x={x}
              y="65"
              width="2.5"
              height="33"
              fill={index === 2 ? jersey.accentColor : jersey.secondaryColor}
            />
          ))}
        </>
      ) : null}

      {jersey.pattern === "solid" ? (
        <path
          d="M 7 91 Q 20 78 36 75 M 89 91 Q 76 78 60 75"
          fill="none"
          stroke={jersey.secondaryColor}
          strokeWidth="2.5"
          opacity="0.7"
        />
      ) : null}
    </g>
  );
}

function renderEars({
  design,
  centerX,
  y,
}: {
  design: RiderAvatarDesign;
  centerX: number;
  y: number;
}) {
  const widthScale: Record<RiderAvatarDesign["earStyle"], number> = {
    angular: 1,
    attached: 0.82,
    cupped: 1.12,
    flat: 0.78,
    "high-set": 0.98,
    "large-lobed": 1.18,
    lobed: 1.02,
    "low-set": 1.02,
    long: 0.94,
    pointed: 0.96,
    prominent: 1.28,
    rounded: 1,
    small: 0.72,
    tapered: 0.9,
    uneven: 1.06,
    wide: 1.38,
  };
  const heightScale: Record<RiderAvatarDesign["earStyle"], number> = {
    angular: 1,
    attached: 0.92,
    cupped: 1.12,
    flat: 0.9,
    "high-set": 0.98,
    "large-lobed": 1.32,
    lobed: 1.16,
    "low-set": 1.04,
    long: 1.4,
    pointed: 1.14,
    prominent: 1.08,
    rounded: 1,
    small: 0.76,
    tapered: 1.12,
    uneven: 1.08,
    wide: 0.96,
  };
  const placementScale =
    design.earStyle === "attached" || design.earStyle === "flat"
      ? 0.08
      : design.earStyle === "prominent" ||
          design.earStyle === "wide" ||
          design.earStyle === "cupped"
        ? 0.58
        : 0.34;
  const width =
    design.version === 3
      ? Math.min(6, design.earWidth * widthScale[design.earStyle])
      : design.earWidth * widthScale[design.earStyle];
  const height = design.earHeight * heightScale[design.earStyle];

  return (
    <g>
      {([-1, 1] as const).map((direction) => {
        const verticalOffset =
          design.earStyle === "high-set"
            ? -2.1
            : design.earStyle === "low-set"
              ? 2.1
              : design.earStyle === "uneven"
                ? direction * 1.35
                : 0;
        const earY = y + verticalOffset;
        const earX =
          centerX + direction * (design.faceWidth / 2 + width * placementScale);
        const innerX = earX - direction * width * 0.72;
        const outerX = earX + direction * width;

        return (
          <g key={direction}>
            {design.earStyle === "angular" ? (
              <path
                d={
                  design.version === 1
                    ? `M ${innerX} ${earY - height * 0.45} L ${outerX} ${earY - height * 0.25} L ${outerX - direction * width * 0.08} ${earY + height * 0.32} Q ${earX} ${earY + height * 0.58} ${innerX} ${earY + height * 0.38} Z`
                    : `M ${innerX} ${earY - height * 0.43} Q ${outerX - direction * width * 0.12} ${earY - height * 0.43} ${outerX} ${earY - height * 0.2} L ${outerX - direction * width * 0.14} ${earY + height * 0.28} Q ${earX} ${earY + height * 0.55} ${innerX} ${earY + height * 0.36} Z`
                }
                fill={design.skinTone}
                stroke={design.skinShadow}
                strokeWidth="0.7"
              />
            ) : design.earStyle === "tapered" || design.earStyle === "pointed" ? (
              <path
                d={
                  design.earStyle === "pointed"
                    ? `M ${innerX} ${earY - height * 0.42} Q ${earX} ${earY - height * 0.5} ${outerX} ${earY - height * 0.2} Q ${outerX - direction * width * 0.18} ${earY + height * 0.4} ${innerX} ${earY + height * 0.36} Z`
                    : `M ${innerX} ${earY - height * 0.42} Q ${outerX} ${earY - height * 0.3} ${outerX - direction * width * 0.2} ${earY + height * 0.08} Q ${earX} ${earY + height * 0.62} ${innerX} ${earY + height * 0.34} Z`
                }
                fill={design.skinTone}
                stroke={design.skinShadow}
                strokeWidth="0.7"
              />
            ) : design.earStyle === "lobed" ||
              design.earStyle === "large-lobed" ? (
              <path
                d={`M ${innerX} ${earY - height * 0.42} Q ${outerX} ${earY - height * 0.35} ${outerX} ${earY + height * 0.12} Q ${outerX - direction * width * 0.08} ${earY + height * 0.5} ${earX} ${earY + height * 0.54} Q ${innerX} ${earY + height * 0.38} ${innerX} ${earY - height * 0.42} Z`}
                fill={design.skinTone}
                stroke={design.skinShadow}
                strokeWidth="0.7"
              />
            ) : (
              <ellipse
                cx={earX}
                cy={earY}
                rx={width}
                ry={height / 2}
                fill={design.skinTone}
                stroke={design.skinShadow}
                strokeWidth="0.7"
              />
            )}
            <path
              d={`M ${outerX - direction * width * 0.18} ${earY - height * 0.12} q ${-direction * width * 0.76} ${-height * 0.2} ${-direction * width * 0.2} ${height * 0.42}`}
              fill="none"
              stroke={design.skinShadow}
              strokeWidth="0.65"
              opacity="0.65"
            />
          </g>
        );
      })}
    </g>
  );
}

function renderHair({
  design,
  faceTop,
}: {
  design: RiderAvatarDesign;
  faceTop: number;
}) {
  const color = design.hairColor;
  const highlight = design.hairHighlight;

  const baseCap = (
    <path
      d={`M 33 ${faceTop + 8} Q 33 ${faceTop - 5} 48 ${faceTop - 7} Q 64 ${faceTop - 5} 63 ${faceTop + 9} Q 55 ${faceTop + 3} 48 ${faceTop + 5} Q 40 ${faceTop + 2} 33 ${faceTop + 8} Z`}
      fill={color}
    />
  );

  let detail: ReactNode = null;

  switch (design.hairStyle) {
    case "bald":
      return null;
    case "receding":
      return (
        <g data-avatar-hair-style="receding" fill={color}>
          <path
            d={`M 33 ${faceTop + 10} Q 33 ${faceTop - 2} 40 ${faceTop - 4} Q 38 ${faceTop + 2} 42 ${faceTop + 6} Q 37 ${faceTop + 4} 33 ${faceTop + 10} Z`}
          />
          <path
            d={`M 63 ${faceTop + 10} Q 63 ${faceTop - 2} 56 ${faceTop - 4} Q 58 ${faceTop + 2} 54 ${faceTop + 6} Q 59 ${faceTop + 4} 63 ${faceTop + 10} Z`}
          />
          <path
            d={`M 40 ${faceTop - 4} Q 48 ${faceTop - 7} 56 ${faceTop - 4}`}
            fill="none"
            stroke={highlight}
            strokeWidth="1"
          />
        </g>
      );
    case "balding":
      return (
        <g data-avatar-hair-style="balding">
          <path
            d={`M 33 ${faceTop + 10} Q 32 ${faceTop + 1} 39 ${faceTop - 2} M 63 ${faceTop + 10} Q 64 ${faceTop + 1} 57 ${faceTop - 2}`}
            fill="none"
            stroke={color}
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d={`M 43 ${faceTop - 2} q 5 -2 10 0`}
            fill="none"
            stroke={color}
            strokeWidth="0.75"
            strokeDasharray="0.8 1.5"
            opacity="0.65"
          />
        </g>
      );
    case "big-afro":
      detail = (
        <g data-avatar-hair-style="big-afro" fill={color} stroke={highlight} strokeWidth="0.55">
          {[27, 33, 39, 45, 51, 57, 63, 69].map((x, index) => (
            <circle key={x} cx={x} cy={faceTop - 3 - (index % 2) * 2} r="6.6" />
          ))}
          {[31, 38, 45, 52, 59, 66].map((x, index) => (
            <circle key={`big-afro-${x}`} cx={x} cy={faceTop - 10 - (index % 2)} r="6.2" />
          ))}
          {[38, 45, 52, 59].map((x) => (
            <circle key={`big-afro-top-${x}`} cx={x} cy={faceTop - 15} r="5.5" />
          ))}
        </g>
      );
      break;
    case "high-top":
      detail = (
        <g data-avatar-hair-style="high-top">
          <path
            d={`M 35 ${faceTop + 4} L 36 ${faceTop - 8} Q 48 ${faceTop - 12} 60 ${faceTop - 8} L 61 ${faceTop + 4} Z`}
            fill={color}
            stroke={highlight}
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <path
            d={`M 39 ${faceTop - 6} Q 48 ${faceTop - 9} 57 ${faceTop - 6}`}
            fill="none"
            stroke={highlight}
            strokeWidth="0.85"
            opacity="0.65"
          />
        </g>
      );
      break;
    case "crew-cut":
      detail = (
        <g data-avatar-hair-style="crew-cut" stroke={highlight} strokeLinecap="round">
          {[37, 41, 45, 49, 53, 57, 61].map((x, index) => (
            <path
              key={x}
              d={`M ${x} ${faceTop + 2} l ${index % 2 ? -0.6 : 0.6} -4.2`}
              strokeWidth="1"
            />
          ))}
        </g>
      );
      break;
    case "widows-peak":
      detail = (
        <g data-avatar-hair-style="widows-peak">
          <path
            d={`M 34 ${faceTop + 5} Q 39 ${faceTop - 4} 46 ${faceTop - 2} L 48 ${faceTop + 5} L 50 ${faceTop - 2} Q 58 ${faceTop - 4} 63 ${faceTop + 5}`}
            fill={color}
            stroke={highlight}
            strokeWidth="0.8"
          />
        </g>
      );
      break;
    case "shoulder-length":
      detail = (
        <g data-avatar-hair-style="shoulder-length" fill={color} stroke={highlight} strokeWidth="0.65">
          <path d={`M 35 ${faceTop - 2} Q 27 ${faceTop + 14} 30 ${faceTop + 49} Q 35 ${faceTop + 43} 37 ${faceTop + 20} Z`} />
          <path d={`M 61 ${faceTop - 2} Q 69 ${faceTop + 14} 66 ${faceTop + 49} Q 61 ${faceTop + 43} 59 ${faceTop + 20} Z`} />
        </g>
      );
      break;
    case "long-waves":
      detail = (
        <g data-avatar-hair-style="long-waves" fill="none" stroke={color} strokeWidth="3.8" strokeLinecap="round">
          <path d={`M 35 ${faceTop} Q 28 ${faceTop + 10} 34 ${faceTop + 20} T 32 ${faceTop + 43}`} />
          <path d={`M 61 ${faceTop} Q 68 ${faceTop + 10} 62 ${faceTop + 20} T 64 ${faceTop + 43}`} />
          <path d={`M 39 ${faceTop - 2} Q 47 ${faceTop - 7} 58 ${faceTop - 2}`} stroke={highlight} strokeWidth="1.1" />
        </g>
      );
      break;
    case "shoulder-curls":
      detail = (
        <g data-avatar-hair-style="shoulder-curls" fill={color} stroke={highlight} strokeWidth="0.35">
          {[-1, 1].flatMap((direction) =>
            [0, 1, 2, 3, 4].map((index) => (
              <circle
                key={`${direction}-${index}`}
                cx={48 + direction * (14.5 + (index % 2) * 2)}
                cy={faceTop + 4 + index * 7.6}
                r="4.5"
              />
            )),
          )}
        </g>
      );
      break;
    case "afro":
      detail = (
        <g fill={color} stroke={highlight} strokeWidth="0.5">
          {[32, 37, 42, 48, 54, 59, 64].map((x, index) => (
            <circle key={x} cx={x} cy={faceTop - 2.5 - (index % 2) * 2} r="5.2" />
          ))}
          {[35, 41, 47, 53, 59].map((x) => (
            <circle key={`afro-${x}`} cx={x} cy={faceTop - 7} r="4.8" />
          ))}
        </g>
      );
      break;
    case "braids":
      detail = (
        <g fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round">
          {[35, 39, 43, 47, 51, 55, 59, 63].map((x, index) => (
            <path
              key={x}
              d={`M ${x} ${faceTop - 4} q ${index % 2 ? 1.4 : -1.4} 5 0 11 q ${index % 2 ? -1.2 : 1.2} 3 0 6`}
            />
          ))}
        </g>
      );
      break;
    case "shaved":
      return (
        <path
          d={`M 34 ${faceTop + 8} Q 34 ${faceTop - 2} 48 ${faceTop - 4} Q 62 ${faceTop - 2} 62 ${faceTop + 8}`}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          opacity="0.58"
        />
      );
    case "buzz":
      detail = (
        <path
          d={`M 35 ${faceTop + 5} Q 48 ${faceTop - 1} 61 ${faceTop + 5}`}
          fill="none"
          stroke={highlight}
          strokeWidth="1.2"
          opacity="0.45"
        />
      );
      break;
    case "side-part":
      detail = (
        <>
          <path
            d={`M 39 ${faceTop - 1} Q 48 ${faceTop + 2} 60 ${faceTop - 2}`}
            fill="none"
            stroke={highlight}
            strokeWidth="1.4"
          />
          <path
            d={`M 40 ${faceTop - 3} L 38 ${faceTop + 6}`}
            stroke={design.backgroundColor}
            strokeWidth="0.9"
          />
        </>
      );
      break;
    case "quiff":
      detail = (
        <path
          d={`M 37 ${faceTop + 1} Q 39 ${faceTop - 11} 47 ${faceTop - 5} Q 53 ${faceTop - 13} 59 ${faceTop - 1}`}
          fill={color}
          stroke={highlight}
          strokeWidth="1"
        />
      );
      break;
    case "football-curl":
      detail = (
        <>
          <path
            d={`M 36 ${faceTop + 1} Q 44 ${faceTop - 7} 59 ${faceTop - 3}`}
            fill="none"
            stroke={highlight}
            strokeWidth="1.25"
          />
          <path
            d={`M 53 ${faceTop + 1} Q 58 ${faceTop + 1} 58 ${faceTop + 7} Q 55 ${faceTop + 4} 52 ${faceTop + 8}`}
            fill="none"
            stroke={color}
            strokeWidth="3.1"
            strokeLinecap="round"
          />
        </>
      );
      break;
    case "fringe":
      detail = (
        <path
          d={`M 34 ${faceTop + 6} L 38 ${faceTop + 12} L 43 ${faceTop + 6} L 48 ${faceTop + 11} L 53 ${faceTop + 5} L 58 ${faceTop + 10} L 63 ${faceTop + 5}`}
          fill={color}
          stroke={color}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      );
      break;
    case "messy":
      detail = (
        <path
          d={`M 35 ${faceTop + 2} L 38 ${faceTop - 8} L 42 ${faceTop - 3} L 46 ${faceTop - 11} L 50 ${faceTop - 4} L 55 ${faceTop - 10} L 58 ${faceTop - 2} L 63 ${faceTop - 6}`}
          fill="none"
          stroke={color}
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
      );
      break;
    case "mohawk":
      detail = (
        <path
          d={`M 42 ${faceTop - 2} L 44 ${faceTop - 12} L 48 ${faceTop - 5} L 51 ${faceTop - 14} L 54 ${faceTop - 3}`}
          fill={color}
          stroke={highlight}
          strokeWidth="1"
          strokeLinejoin="round"
        />
      );
      break;
    case "undercut":
      detail = (
        <>
          <path
            d={`M 35 ${faceTop + 7} Q 48 ${faceTop + 2} 62 ${faceTop + 7}`}
            fill="none"
            stroke={design.skinShadow}
            strokeWidth="1.6"
            opacity="0.32"
          />
          <path
            d={`M 38 ${faceTop} Q 47 ${faceTop - 8} 60 ${faceTop - 2}`}
            fill="none"
            stroke={highlight}
            strokeWidth="1.35"
          />
        </>
      );
      break;
    case "slicked":
      detail = (
        <>
          <path
            d={`M 37 ${faceTop + 1} Q 46 ${faceTop - 5} 60 ${faceTop - 2}`}
            fill="none"
            stroke={highlight}
            strokeWidth="1.1"
          />
          <path
            d={`M 39 ${faceTop + 3} Q 48 ${faceTop - 2} 61 ${faceTop}`}
            fill="none"
            stroke={highlight}
            strokeWidth="0.8"
          />
        </>
      );
      break;
    case "waves":
      detail = (
        <path
          d={`M 35 ${faceTop + 1} q 4 -4 8 0 t 8 0 t 8 0`}
          fill="none"
          stroke={highlight}
          strokeWidth="1.4"
        />
      );
      break;
    case "curly":
    case "coily": {
      const radius = design.hairStyle === "coily" ? 2.7 : 3.5;
      detail = (
        <g fill={color} stroke={highlight} strokeWidth="0.45">
          {[35, 40, 45, 50, 55, 60].map((x, index) => (
            <circle
              key={x}
              cx={x}
              cy={faceTop - 1 + (index % 2) * 1.4}
              r={radius}
            />
          ))}
          {[38, 44, 50, 56].map((x) => (
            <circle key={`lower-${x}`} cx={x} cy={faceTop + 3.5} r={radius} />
          ))}
        </g>
      );
      break;
    }
    case "short-locks":
      detail = (
        <g stroke={color} strokeWidth="3.2" strokeLinecap="round">
          {[36, 41, 46, 51, 56, 61].map((x, index) => (
            <path
              key={x}
              d={`M ${x} ${faceTop - 3} q ${index % 2 ? 1 : -1} 5 0 10`}
            />
          ))}
        </g>
      );
      break;
    case "dreadlocks":
    case "long-dreadlocks": {
      const lockEnd =
        design.hairStyle === "long-dreadlocks" ? faceTop + 39 : faceTop + 25;
      detail = (
        <g stroke={color} strokeWidth="2.25" strokeLinecap="round" fill="none">
          {[33, 36, 39].map((x, index) => (
            <path
              key={`left-lock-${x}`}
              d={`M ${x + 2} ${faceTop - 1 + index * 0.5} Q ${x - 1.5} ${faceTop + 11} ${x - 1 - (index % 2)} ${lockEnd - index * 1.3}`}
            />
          ))}
          {[57, 60, 63].map((x, index) => (
            <path
              key={`right-lock-${x}`}
              d={`M ${x - 2} ${faceTop - 1 + index * 0.5} Q ${x + 1.5} ${faceTop + 11} ${x + 1 + (index % 2)} ${lockEnd - index * 1.3}`}
            />
          ))}
          <g stroke={highlight} strokeWidth="0.55" opacity="0.55">
            <path d={`M 33 ${faceTop + 6} Q 31 ${faceTop + 15} 32 ${lockEnd - 5}`} />
            <path d={`M 63 ${faceTop + 6} Q 65 ${faceTop + 15} 64 ${lockEnd - 5}`} />
          </g>
        </g>
      );
      break;
    }
    case "ponytail":
      detail = (
        <>
          <ellipse cx="63.5" cy={faceTop + 2} rx="3.2" ry="4" fill={color} />
          <path
            d={`M 64 ${faceTop + 2} Q 72 ${faceTop + 11} 65 ${faceTop + 29} Q 61 ${faceTop + 19} 62 ${faceTop + 6} Z`}
            fill={color}
            stroke={highlight}
            strokeWidth="0.7"
          />
        </>
      );
      break;
    case "man-bun":
      detail = (
        <>
          <circle cx="59.5" cy={faceTop - 7} r="5.2" fill={color} />
          <path
            d={`M 54 ${faceTop - 7} Q 60 ${faceTop - 11} 64 ${faceTop - 5}`}
            fill="none"
            stroke={highlight}
            strokeWidth="0.9"
          />
        </>
      );
      break;
    case "crop":
    default:
      detail = (
        <path
          d={`M 37 ${faceTop + 1} L 39 ${faceTop - 4} L 43 ${faceTop} L 47 ${faceTop - 5} L 51 ${faceTop} L 55 ${faceTop - 4} L 59 ${faceTop + 1}`}
          fill="none"
          stroke={highlight}
          strokeWidth="1.2"
        />
      );
      break;
  }

  return (
    <g>
      {baseCap}
      {detail}
    </g>
  );
}

function renderBrows({
  design,
  leftEyeX,
  rightEyeX,
}: {
  design: RiderAvatarDesign;
  leftEyeX: number;
  rightEyeX: number;
}) {
  const browWidth =
    design.eyeWidth +
    (design.browStyle === "heavy" || design.browStyle === "bushy"
      ? 2.4
      : design.browStyle === "soft" || design.browStyle === "thin"
        ? 1
        : 1.6);
  const strokeWidth =
    design.browStyle === "heavy" || design.browStyle === "bushy"
      ? 2.35
      : design.browStyle === "soft"
        ? 1.25
        : design.browStyle === "thin"
          ? 0.8
          : 1.65;
  const archHeight =
    design.browStyle === "arched"
      ? -2.4
      : design.browStyle === "rounded"
        ? -2.8
      : design.browStyle === "straight"
        ? -0.1
        : design.browStyle === "low-angled" || design.browStyle === "furrowed"
          ? 0.8
          : -1.2;
  const outerOffset =
    design.browStyle === "low-angled"
      ? 1.1
      : design.browStyle === "furrowed"
        ? -0.8
        : 0.5;

  return (
    <g
      fill="none"
      stroke={design.hairColor}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    >
      <path
        d={`M ${leftEyeX - browWidth / 2} ${design.browY + outerOffset} Q ${leftEyeX} ${design.browY + archHeight} ${leftEyeX + browWidth / 2} ${design.browY}`}
      />
      <path
        d={`M ${rightEyeX - browWidth / 2} ${design.browY} Q ${rightEyeX} ${design.browY + archHeight} ${rightEyeX + browWidth / 2} ${design.browY + outerOffset}`}
      />
    </g>
  );
}

function renderEye({
  design,
  x,
  y,
  direction,
}: {
  design: RiderAvatarDesign;
  x: number;
  y: number;
  direction: -1 | 1;
}) {
  const heightByStyle: Record<RiderAvatarDesign["eyeStyle"], number> = {
    almond: 2.2,
    crescent: 1.2,
    deep: 2.05,
    droopy: 2.2,
    downturned: 2.15,
    "heavy-lidded": 1.7,
    hooded: 1.8,
    large: 3.25,
    laughing: 1.15,
    monolid: 1.55,
    narrow: 1.45,
    piercing: 1.25,
    prominent: 2.95,
    round: 2.75,
    sharp: 1.9,
    sleepy: 1.65,
    small: 1.65,
    soft: 2.3,
    squinting: 1.05,
    upturned: 2.05,
    "wide-open": 3.55,
  };
  const eyeHeight = heightByStyle[design.eyeStyle];
  const styleTilt =
    design.eyeStyle === "upturned"
      ? 0.95
      : design.eyeStyle === "downturned"
        ? -0.95
        : 0;
  const tilt = (design.eyeTilt + styleTilt) * direction;
  const leftX = x - design.eyeWidth / 2;
  const rightX = x + design.eyeWidth / 2;

  if (design.eyeStyle === "laughing" || design.eyeStyle === "crescent") {
    const curveDepth = design.eyeStyle === "laughing" ? 2.45 : 1.8;

    return (
      <g data-avatar-eye-style={design.eyeStyle}>
        <path
          d={`M ${leftX} ${y + tilt / 2} Q ${x} ${y - curveDepth} ${rightX} ${y - tilt / 2}`}
          fill="none"
          stroke={design.skinShadow}
          strokeWidth={design.eyeStyle === "laughing" ? 1.25 : 1}
          strokeLinecap="round"
        />
        {design.eyeStyle === "laughing" ? (
          <path
            d={`M ${leftX + 0.8} ${y + 1.3} Q ${x} ${y + 2.1} ${rightX - 0.8} ${y + 1.3}`}
            fill="none"
            stroke={design.skinShadow}
            strokeWidth="0.55"
            opacity="0.45"
          />
        ) : null}
      </g>
    );
  }

  const eyePath =
    design.eyeStyle === "sharp" || design.eyeStyle === "piercing"
      ? `M ${leftX} ${y + tilt / 2} Q ${x} ${y - eyeHeight * 0.85} ${rightX} ${y - tilt / 2} L ${x + design.eyeWidth * 0.18} ${y + eyeHeight * 0.78} Q ${x} ${y + eyeHeight} ${leftX} ${y + tilt / 2} Z`
      : design.eyeStyle === "sleepy" || design.eyeStyle === "heavy-lidded"
        ? `M ${leftX} ${y + tilt / 2} Q ${x} ${y - eyeHeight * 0.35} ${rightX} ${y - tilt / 2} Q ${x} ${y + eyeHeight} ${leftX} ${y + tilt / 2} Z`
        : design.eyeStyle === "droopy"
          ? `M ${leftX} ${y - 0.5 + tilt / 2} Q ${x} ${y - eyeHeight * 0.72} ${rightX} ${y + 0.8 - tilt / 2} Q ${x} ${y + eyeHeight * 1.15} ${leftX} ${y - 0.5 + tilt / 2} Z`
        : `M ${leftX} ${y + tilt / 2} Q ${x} ${y - eyeHeight} ${rightX} ${y - tilt / 2} Q ${x} ${y + eyeHeight} ${leftX} ${y + tilt / 2} Z`;
  const irisScale =
    design.eyeStyle === "prominent" ||
    design.eyeStyle === "large" ||
    design.eyeStyle === "wide-open"
      ? 0.83
      : design.eyeStyle === "round"
        ? 0.76
        : 0.72;
  const pupilOffset =
    design.gazeStyle === "left"
      ? -0.75
      : design.gazeStyle === "right"
        ? 0.75
        : design.gazeStyle === "crossed"
          ? -direction * 0.68
          : design.gazeStyle === "wall-eyed"
            ? direction * 0.68
            : 0;
  const irisX = x + pupilOffset;
  const irisColor = direction === 1 ? design.rightEyeColor : design.eyeColor;

  return (
    <g>
      {design.eyeStyle === "deep" ||
      design.eyeStyle === "hooded" ||
      design.eyeStyle === "monolid" ||
      design.eyeStyle === "sleepy" ||
      design.eyeStyle === "squinting" ||
      design.eyeStyle === "heavy-lidded" ||
      design.eyeStyle === "droopy" ? (
        <path
          d={
            design.eyeStyle === "monolid" || design.eyeStyle === "squinting"
              ? `M ${leftX - 0.2} ${y - 1.5} Q ${x} ${y - 2.5} ${rightX + 0.2} ${y - 1.5}`
              : `M ${leftX - 0.4} ${y - 2.2} Q ${x} ${y - 4} ${rightX + 0.4} ${y - 2.2}`
          }
          fill="none"
          stroke={design.skinShadow}
          strokeWidth="0.65"
          opacity="0.55"
        />
      ) : null}
      <path
        d={eyePath}
        fill="#F7F3EA"
        stroke={design.skinShadow}
        strokeWidth="0.65"
      />
      <circle cx={irisX} cy={y} r={eyeHeight * irisScale} fill={irisColor} />
      <circle
        cx={irisX}
        cy={y}
        r={Math.max(0.75, eyeHeight * 0.34)}
        fill="#171513"
      />
      <circle
        cx={irisX - 0.45}
        cy={y - 0.55}
        r="0.38"
        fill="#FFFFFF"
        opacity="0.85"
      />
    </g>
  );
}

function renderNose({
  design,
  layout,
}: {
  design: RiderAvatarDesign;
  layout: RiderAvatarFeatureLayout;
}) {
  const centerX = 48;
  const topY = layout.noseTopY;
  const bottomY = layout.noseBaseY;
  const widthFactor: Record<RiderAvatarDesign["noseStyle"], number> = {
    angular: 0.94,
    aquiline: 0.9,
    bulbous: 1.26,
    broad: 1.22,
    button: 0.88,
    compact: 0.92,
    crooked: 1,
    drooping: 1.04,
    eagle: 1.08,
    fine: 0.66,
    flared: 1.38,
    flat: 1.2,
    hooked: 0.92,
    long: 0.9,
    massive: 1.52,
    minimal: 0.54,
    petite: 0.68,
    potato: 1.48,
    roman: 1.06,
    rounded: 1.08,
    snub: 1.02,
    straight: 1,
    tapered: 0.82,
    upturned: 0.9,
    "wide-bridge": 1.3,
  };
  const halfWidth = (design.noseWidth * widthFactor[design.noseStyle]) / 2;
  const bridgeOffset =
    design.noseStyle === "angular"
      ? 1.15
      : design.noseStyle === "aquiline" ||
          design.noseStyle === "hooked" ||
          design.noseStyle === "roman" ||
          design.noseStyle === "eagle" ||
          design.noseStyle === "drooping"
        ? 1.35
        : design.noseStyle === "tapered"
          ? 0.45
          : 0.8;
  const bridgePath =
    design.noseStyle === "aquiline" ||
    design.noseStyle === "hooked" ||
    design.noseStyle === "roman" ||
    design.noseStyle === "eagle" ||
    design.noseStyle === "drooping"
      ? `M ${centerX - bridgeOffset} ${topY} C ${centerX - (design.noseStyle === "roman" ? 2.7 : 2.2)} ${topY + (bottomY - topY) * 0.42}, ${centerX - 0.2} ${bottomY - 2.2}, ${centerX - halfWidth} ${bottomY - (["hooked", "eagle", "drooping"].includes(design.noseStyle) ? -0.5 : 0.8)}`
      : design.noseStyle === "crooked"
        ? `M ${centerX - 0.7} ${topY} C ${centerX + 1.8} ${topY + (bottomY - topY) * 0.3}, ${centerX - 2.2} ${topY + (bottomY - topY) * 0.7}, ${centerX - halfWidth} ${bottomY - 0.7}`
      : design.noseStyle === "button" ||
          design.noseStyle === "snub" ||
          design.noseStyle === "petite" ||
          design.noseStyle === "upturned"
        ? `M ${centerX - bridgeOffset * 0.7} ${topY + 1} Q ${centerX - 0.5} ${bottomY - 2.2} ${centerX - halfWidth} ${bottomY - 0.7}`
        : design.noseStyle === "minimal"
          ? `M ${centerX - 0.25} ${topY + 2.5} Q ${centerX - 0.4} ${bottomY - 0.6} ${centerX - halfWidth} ${bottomY}`
        : design.noseStyle === "flat"
          ? `M ${centerX - bridgeOffset * 0.55} ${topY + 1.2} Q ${centerX - 0.3} ${bottomY - 1.5} ${centerX - halfWidth} ${bottomY - 0.5}`
        : `M ${centerX - bridgeOffset} ${topY} Q ${centerX - bridgeOffset - 0.6} ${topY + (bottomY - topY) * 0.55} ${centerX - halfWidth} ${bottomY - 1}`;
  const basePath =
    design.noseStyle === "angular"
      ? `M ${centerX - halfWidth} ${bottomY - 1} L ${centerX} ${bottomY + 0.9} L ${centerX + halfWidth} ${bottomY - 1}`
      : design.noseStyle === "snub" ||
          design.noseStyle === "flat" ||
          design.noseStyle === "upturned" ||
          design.noseStyle === "minimal"
        ? `M ${centerX - halfWidth} ${bottomY} Q ${centerX} ${bottomY - 0.8} ${centerX + halfWidth} ${bottomY}`
        : design.noseStyle === "bulbous" ||
            design.noseStyle === "potato" ||
            design.noseStyle === "massive"
          ? `M ${centerX - halfWidth} ${bottomY - 0.6} Q ${centerX - halfWidth * 0.6} ${bottomY + 1.5} ${centerX} ${bottomY + 1.6} Q ${centerX + halfWidth * 0.6} ${bottomY + 1.5} ${centerX + halfWidth} ${bottomY - 0.6}`
        : `M ${centerX - halfWidth} ${bottomY - 1} Q ${centerX - halfWidth - 1} ${bottomY + 0.5} ${centerX} ${bottomY + 1} Q ${centerX + halfWidth + 1} ${bottomY + 0.5} ${centerX + halfWidth} ${bottomY - 1}`;
  const showsNostrils = ["broad", "bulbous", "button", "flared", "flat", "massive", "potato", "rounded", "snub", "upturned", "wide-bridge"].includes(
    design.noseStyle,
  );

  return (
    <g
      data-avatar-nose-style={
        design.version === 3 ? design.noseStyle : undefined
      }
      fill="none"
      stroke={design.skinShadow}
      strokeLinecap="round"
    >
      <path d={bridgePath} strokeWidth="0.75" opacity="0.7" />
      <path d={basePath} strokeWidth="0.85" />
      {showsNostrils ? (
        <>
          <circle
            cx={centerX - halfWidth + 0.1}
            cy={bottomY}
            r="0.55"
            fill={design.skinShadow}
            stroke="none"
          />
          <circle
            cx={centerX + halfWidth - 0.1}
            cy={bottomY}
            r="0.55"
            fill={design.skinShadow}
            stroke="none"
          />
        </>
      ) : null}
      {design.noseStyle === "aquiline" ||
      design.noseStyle === "hooked" ||
      design.noseStyle === "long" ||
      design.noseStyle === "roman" ||
      design.noseStyle === "eagle" ||
      design.noseStyle === "drooping" ? (
        <path
          d={`M ${centerX + 0.8} ${topY + 1.4} Q ${centerX + 1.6} ${(topY + bottomY) / 2} ${centerX + halfWidth * 0.55} ${bottomY - 1.2}`}
          stroke={design.skinHighlight}
          strokeWidth="0.55"
          opacity="0.45"
        />
      ) : null}
    </g>
  );
}

function renderMouth({
  design,
  layout,
}: {
  design: RiderAvatarDesign;
  layout: RiderAvatarFeatureLayout;
}) {
  const centerX = 48;
  const y = layout.mouthY;
  const widthFactor: Record<RiderAvatarDesign["mouthStyle"], number> = {
    balanced: 1,
    "big-grin": 1.28,
    bowed: 0.98,
    clenched: 1.08,
    "crooked-smile": 1.08,
    defined: 0.94,
    downturned: 0.96,
    flat: 1,
    full: 1.03,
    gritted: 1.04,
    grimace: 1.02,
    narrow: 0.82,
    open: 0.94,
    "open-smile": 1.12,
    plush: 1.08,
    pursed: 0.68,
    rictus: 1.12,
    smile: 1.08,
    smirk: 1.02,
    soft: 0.95,
    "thin-lips": 0.92,
    underbite: 1.02,
    wide: 1.15,
  };
  const fullnessByStyle: Record<RiderAvatarDesign["mouthStyle"], number> = {
    balanced: 1.15,
    "big-grin": 2.3,
    bowed: 1.5,
    clenched: 0.8,
    "crooked-smile": 1.1,
    defined: 1.05,
    downturned: 1.05,
    flat: 0.8,
    full: 2.1,
    gritted: 1.2,
    grimace: 0.9,
    narrow: 1,
    open: 2.1,
    "open-smile": 2.15,
    plush: 2.65,
    pursed: 1.4,
    rictus: 0.9,
    smile: 1.15,
    smirk: 1.05,
    soft: 1.55,
    "thin-lips": 0.42,
    underbite: 1.35,
    wide: 1,
  };
  const halfWidth = (design.mouthWidth * widthFactor[design.mouthStyle]) / 2;
  const fullness = fullnessByStyle[design.mouthStyle];
  const expressionCurve =
    design.mouthStyle === "smile" ||
    design.mouthStyle === "open-smile" ||
    design.mouthStyle === "big-grin" ||
    design.mouthStyle === "crooked-smile"
      ? 1.8
      : design.mouthStyle === "downturned" ||
          design.mouthStyle === "grimace" ||
          design.mouthStyle === "rictus"
        ? -1.8
        : design.mouthStyle === "flat"
          ? 0
          : design.mouthCurve;
  const cupidDepth = design.mouthStyle === "bowed" ? 0.95 : 0.2;
  const lipColor = shiftForLip(
    design.skinShadow,
    design.mouthStyle === "full" || design.mouthStyle === "plush" ? 12 : 5,
  );

  if (
    design.mouthStyle === "open" ||
    design.mouthStyle === "open-smile" ||
    design.mouthStyle === "big-grin"
  ) {
    const openingHeight =
      design.mouthStyle === "big-grin"
        ? 4.2
        : design.mouthStyle === "open-smile"
          ? 3.1
          : 3.8;

    return (
      <g>
        <path
          d={`M ${centerX - halfWidth} ${y} Q ${centerX} ${y - fullness} ${centerX + halfWidth} ${y} Q ${centerX} ${y + openingHeight} ${centerX - halfWidth} ${y} Z`}
          fill="#3A1E1B"
          stroke={lipColor}
          strokeWidth="0.9"
        />
        <path
          d={`M ${centerX - halfWidth * 0.76} ${y + 0.2} Q ${centerX} ${y + 1.1} ${centerX + halfWidth * 0.76} ${y + 0.2}`}
          fill="none"
          stroke="#F5EEE3"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        {design.mouthStyle === "open" ? (
          <path
            d={`M ${centerX - halfWidth * 0.45} ${y + openingHeight - 0.65} Q ${centerX} ${y + openingHeight - 1.35} ${centerX + halfWidth * 0.45} ${y + openingHeight - 0.65}`}
            fill="none"
            stroke="#B76C67"
            strokeWidth="0.85"
            strokeLinecap="round"
          />
        ) : null}
      </g>
    );
  }

  if (design.mouthStyle === "gritted" || design.mouthStyle === "clenched") {
    return (
      <g
        data-avatar-mouth-style={
          design.version === 3 ? design.mouthStyle : undefined
        }
      >
        <path
          d={`M ${centerX - halfWidth} ${y} Q ${centerX} ${y - 1.3} ${centerX + halfWidth} ${y} Q ${centerX} ${y + 2.2} ${centerX - halfWidth} ${y} Z`}
          fill="#F3EEE5"
          stroke={lipColor}
          strokeWidth="0.9"
        />
        <path
          d={`M ${centerX - halfWidth * 0.85} ${y + 0.65} H ${centerX + halfWidth * 0.85}`}
          stroke={design.skinShadow}
          strokeWidth="0.45"
        />
        {design.mouthStyle === "clenched" ? (
          <path
            d={`M ${centerX - halfWidth * 0.72} ${y + 2.8} Q ${centerX} ${y + 4.1} ${centerX + halfWidth * 0.72} ${y + 2.8}`}
            fill="none"
            stroke={design.skinShadow}
            strokeWidth="0.75"
            opacity="0.6"
          />
        ) : null}
      </g>
    );
  }

  if (design.mouthStyle === "smirk") {
    return (
      <path
        d={`M ${centerX - halfWidth} ${y + 0.8} Q ${centerX} ${y + 0.7} ${centerX + halfWidth} ${y - 1.2}`}
        fill="none"
        stroke={lipColor}
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    );
  }

  if (design.mouthStyle === "crooked-smile") {
    return (
      <g data-avatar-mouth-style="crooked-smile">
        <path
          d={`M ${centerX - halfWidth} ${y + 1.5} Q ${centerX} ${y + 0.7} ${centerX + halfWidth} ${y - 1.2}`}
          fill="none"
          stroke={lipColor}
          strokeWidth="1.45"
          strokeLinecap="round"
        />
        <path
          d={`M ${centerX + halfWidth * 0.58} ${y - 0.4} q 1.2 -0.8 1.8 0.2`}
          fill="none"
          stroke={design.skinShadow}
          strokeWidth="0.55"
        />
      </g>
    );
  }

  if (design.mouthStyle === "pursed") {
    return (
      <path
        d={`M ${centerX - halfWidth} ${y} Q ${centerX} ${y - 1.8} ${centerX + halfWidth} ${y} Q ${centerX} ${y + 1.8} ${centerX - halfWidth} ${y} Z`}
        fill={lipColor}
        stroke={design.skinShadow}
        strokeWidth="0.45"
      />
    );
  }

  if (design.mouthStyle === "rictus") {
    return (
      <g data-avatar-mouth-style="rictus">
        <path
          d={`M ${centerX - halfWidth} ${y - 1} L ${centerX - halfWidth * 0.66} ${y + 1.2} Q ${centerX} ${y - 0.2} ${centerX + halfWidth * 0.66} ${y + 1.2} L ${centerX + halfWidth} ${y - 1}`}
          fill="none"
          stroke={lipColor}
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (design.mouthStyle === "underbite") {
    return (
      <g data-avatar-mouth-style="underbite">
        <path
          d={`M ${centerX - halfWidth * 0.88} ${y - 0.4} Q ${centerX} ${y - 1.2} ${centerX + halfWidth * 0.88} ${y - 0.4}`}
          fill="none"
          stroke={lipColor}
          strokeWidth="0.85"
        />
        <path
          d={`M ${centerX - halfWidth} ${y + 0.5} Q ${centerX} ${y + 2.6} ${centerX + halfWidth} ${y + 0.5} Q ${centerX} ${y + 1.2} ${centerX - halfWidth} ${y + 0.5} Z`}
          fill={lipColor}
        />
      </g>
    );
  }

  return (
    <g>
      <path
        d={`M ${centerX - halfWidth} ${y} Q ${centerX - halfWidth / 2} ${y - fullness + expressionCurve * 0.2} ${centerX} ${y - cupidDepth} Q ${centerX + halfWidth / 2} ${y - fullness + expressionCurve * 0.2} ${centerX + halfWidth} ${y}`}
        fill={lipColor}
        opacity="0.85"
      />
      <path
        d={`M ${centerX - halfWidth} ${y} Q ${centerX} ${y + fullness + expressionCurve * 0.34} ${centerX + halfWidth} ${y} Q ${centerX} ${y + 0.25} ${centerX - halfWidth} ${y} Z`}
        fill={lipColor}
      />
      <path
        d={`M ${centerX - halfWidth} ${y} Q ${centerX} ${y + expressionCurve * 0.5} ${centerX + halfWidth} ${y}`}
        fill="none"
        stroke={design.skinShadow}
        strokeWidth="0.65"
        strokeLinecap="round"
      />
    </g>
  );
}

function renderFacialHair({
  design,
  faceBottom,
}: {
  design: RiderAvatarDesign;
  faceBottom: number;
}) {
  const color = design.hairColor;
  const opacity = design.facialHairStyle === "stubble" ? 0.28 : 0.72;

  if (design.facialHairStyle === "clean") {
    return null;
  }

  if (design.facialHairStyle === "five-o-clock") {
    const shadowDots = [
      [36, faceBottom - 13],
      [39, faceBottom - 9],
      [42, faceBottom - 6],
      [45, faceBottom - 4],
      [48, faceBottom - 3],
      [51, faceBottom - 4],
      [54, faceBottom - 6],
      [57, faceBottom - 9],
      [60, faceBottom - 13],
      [40, faceBottom - 12],
      [44, faceBottom - 9],
      [52, faceBottom - 9],
      [56, faceBottom - 12],
    ];

    return (
      <g data-avatar-facial-hair="five-o-clock">
        <path
          d={`M 34 ${faceBottom - 16} Q 36 ${faceBottom - 6} 43 ${faceBottom - 2} Q 48 ${faceBottom + 0.5} 53 ${faceBottom - 2} Q 60 ${faceBottom - 6} 62 ${faceBottom - 16} Q 58 ${faceBottom - 11} 54 ${faceBottom - 9} Q 48 ${faceBottom - 6.5} 42 ${faceBottom - 9} Q 38 ${faceBottom - 11} 34 ${faceBottom - 16} Z`}
          fill="#626966"
          opacity="0.2"
        />
        <g fill="#4F5552" opacity="0.42">
          {shadowDots.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="0.34" />
          ))}
        </g>
        <path
          d={`M 41 ${faceBottom - 12.7} Q 48 ${faceBottom - 14.2} 55 ${faceBottom - 12.7}`}
          fill="none"
          stroke="#555B58"
          strokeWidth="0.7"
          strokeDasharray="0.7 1"
          opacity="0.5"
        />
      </g>
    );
  }

  if (
    design.facialHairStyle === "moustache" ||
    design.facialHairStyle === "thick-moustache" ||
    design.facialHairStyle === "handlebar"
  ) {
    const thick = design.facialHairStyle !== "moustache";

    return (
      <g>
        <path
          d={`M ${thick ? 38 : 40} ${faceBottom - 12.5} Q 43 ${faceBottom - (thick ? 16 : 15)} 48 ${faceBottom - 12.8} Q 53 ${faceBottom - (thick ? 16 : 15)} ${thick ? 58 : 56} ${faceBottom - 12.5} Q 53 ${faceBottom - (thick ? 9.6 : 10.5)} 48 ${faceBottom - 12} Q 43 ${faceBottom - (thick ? 9.6 : 10.5)} ${thick ? 38 : 40} ${faceBottom - 12.5} Z`}
          fill={color}
          opacity={thick ? 0.82 : 0.78}
        />
        {design.facialHairStyle === "handlebar" ? (
          <path
            d={`M 40 ${faceBottom - 12.3} Q 35 ${faceBottom - 9.4} 34 ${faceBottom - 13.4} M 56 ${faceBottom - 12.3} Q 61 ${faceBottom - 9.4} 62 ${faceBottom - 13.4}`}
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        ) : null}
      </g>
    );
  }

  if (design.facialHairStyle === "goatee") {
    return (
      <>
        <path
          d={`M 41 ${faceBottom - 12.6} Q 48 ${faceBottom - 15} 55 ${faceBottom - 12.6}`}
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          opacity="0.75"
        />
        <path
          d={`M 44 ${faceBottom - 8} Q 48 ${faceBottom - 4} 52 ${faceBottom - 8} L 51 ${faceBottom - 2} Q 48 ${faceBottom} 45 ${faceBottom - 2} Z`}
          fill={color}
          opacity="0.68"
        />
      </>
    );
  }

  if (design.facialHairStyle === "sideburns") {
    return (
      <g fill={color} opacity="0.72">
        <path d={`M 33 ${faceBottom - 27} Q 36 ${faceBottom - 23} 37 ${faceBottom - 15} L 34 ${faceBottom - 13} Q 32 ${faceBottom - 20} 33 ${faceBottom - 27} Z`} />
        <path d={`M 63 ${faceBottom - 27} Q 60 ${faceBottom - 23} 59 ${faceBottom - 15} L 62 ${faceBottom - 13} Q 64 ${faceBottom - 20} 63 ${faceBottom - 27} Z`} />
      </g>
    );
  }

  if (design.facialHairStyle === "chinstrap") {
    return (
      <path
        d={`M 33 ${faceBottom - 15} Q 35 ${faceBottom - 5} 43 ${faceBottom - 1.2} Q 48 ${faceBottom + 1.2} 53 ${faceBottom - 1.2} Q 61 ${faceBottom - 5} 63 ${faceBottom - 15}`}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.72"
      />
    );
  }

  if (
    design.facialHairStyle === "full-beard" ||
    design.facialHairStyle === "long-beard"
  ) {
    const long = design.facialHairStyle === "long-beard";
    const beardBottom = faceBottom + (long ? 9 : 3);

    return (
      <g fill={color} opacity="0.86">
        <path
          d={`M 32 ${faceBottom - 22} Q 33 ${faceBottom - 5} 42 ${beardBottom - 1} Q 48 ${beardBottom + (long ? 3 : 0)} 54 ${beardBottom - 1} Q 63 ${faceBottom - 5} 64 ${faceBottom - 22} L 60 ${faceBottom - 16} Q 57 ${faceBottom - 10} 55 ${faceBottom - 8} Q 48 ${faceBottom - 5} 41 ${faceBottom - 8} Q 39 ${faceBottom - 10} 36 ${faceBottom - 16} Z`}
        />
        <path
          d={`M 39 ${faceBottom - 12.7} Q 43 ${faceBottom - 15.7} 48 ${faceBottom - 12.8} Q 53 ${faceBottom - 15.7} 57 ${faceBottom - 12.7} Q 52 ${faceBottom - 9.8} 48 ${faceBottom - 12} Q 44 ${faceBottom - 9.8} 39 ${faceBottom - 12.7} Z`}
        />
      </g>
    );
  }

  const beardTop =
    design.facialHairStyle === "short-beard"
      ? faceBottom - 19
      : faceBottom - 14;

  return (
    <path
      d={`M 33 ${beardTop} Q 35 ${faceBottom - 5} 43 ${faceBottom - 1} Q 48 ${faceBottom + 2} 53 ${faceBottom - 1} Q 61 ${faceBottom - 5} 63 ${beardTop} Q 58 ${faceBottom - 9} 55 ${faceBottom - 8} Q 48 ${faceBottom - 5} 41 ${faceBottom - 8} Q 38 ${faceBottom - 9} 33 ${beardTop} Z`}
      fill={color}
      opacity={opacity}
    />
  );
}

function renderFaceMarks({ design }: { design: RiderAvatarDesign }) {
  if (design.faceMark === "none") {
    return null;
  }

  if (design.faceMark === "left-scar" || design.faceMark === "right-scar") {
    const x = design.faceMark === "left-scar" ? 37 : 59;
    return (
      <path
        d={`M ${x} 44 l ${design.faceMark === "left-scar" ? 3 : -3} 6`}
        stroke={design.skinShadow}
        strokeWidth="0.8"
        strokeLinecap="round"
        opacity="0.55"
      />
    );
  }

  if (design.faceMark === "beauty-mark") {
    return <circle cx="57.5" cy="51" r="0.7" fill="#4C3129" opacity="0.72" />;
  }

  if (design.faceMark === "birthmark") {
    return (
      <path
        d="M 36 46 q 2.2 -2.3 4.7 -0.4 q 1.1 2.4 -1.7 4 q -3 0.5 -3 -3.6 Z"
        fill={design.skinShadow}
        opacity="0.22"
      />
    );
  }

  if (design.faceMark === "cleft-chin") {
    return (
      <path
        d="M 46.6 61.5 Q 48 60.7 49.4 61.5"
        fill="none"
        stroke={design.skinShadow}
        strokeWidth="0.7"
        strokeLinecap="round"
        opacity="0.58"
      />
    );
  }

  if (design.faceMark === "dimples") {
    return (
      <g fill="none" stroke={design.skinShadow} strokeWidth="0.65" opacity="0.48">
        <path d="M 38.5 55.5 q 1.2 1.1 0 2.2" />
        <path d="M 57.5 55.5 q -1.2 1.1 0 2.2" />
      </g>
    );
  }

  const freckles =
    design.faceMark === "freckles"
      ? [
          [37, 43],
          [40, 44],
          [43, 43.5],
          [53, 43.5],
          [56, 44],
          [59, 43],
        ]
      : design.faceMark === "cheek-freckles"
        ? [
            [35, 48],
            [38, 49],
            [58, 49],
            [61, 48],
          ]
        : [
            [38, 48],
            [41, 49],
            [55, 49],
            [58, 48],
            [48, 54],
          ];

  return (
    <g
      fill={design.skinShadow}
      opacity={design.faceMark === "sun-kissed" ? 0.28 : 0.45}
    >
      {freckles.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="0.45" />
      ))}
    </g>
  );
}

function shiftForLip(color: string, amount: number): string {
  const normalized = color.replace("#", "");
  const red = Math.min(
    255,
    Number.parseInt(normalized.slice(0, 2), 16) + amount + 12,
  );
  const green = Math.min(
    255,
    Number.parseInt(normalized.slice(2, 4), 16) + amount,
  );
  const blue = Math.min(
    255,
    Number.parseInt(normalized.slice(4, 6), 16) + amount,
  );

  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}
