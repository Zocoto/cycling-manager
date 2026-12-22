import { memo } from "react";

type RaceFinishLineProps = {
  mode: "top" | "side";
  linePct: number;
  roadLeftY?: number;
  roadRightY?: number;
  roadDepthY?: number;
};

// Keep the two-pixel timing seam on the front-wheel coordinate, independently
// of the road width. Only the side camera needs the grade of the final climb.
export const RaceFinishLine = memo(function RaceFinishLine({
  mode,
  linePct,
  roadLeftY = 174,
  roadRightY = 174,
  roadDepthY = 70,
}: RaceFinishLineProps) {
  const overhead = mode === "top";
  const vergeY = roadLeftY + (roadRightY - roadLeftY) * linePct / 100;
  const mastHeight = Math.min(104, Math.max(30, vergeY - 62));

  return (
    <div
      aria-hidden="true"
      data-race-finish-line={mode}
      className="pointer-events-none absolute z-[11] -ml-3 w-6"
      style={{
        left: `${linePct}%`,
        top: overhead ? "12%" : `${vergeY / 320 * 100}%`,
        height: overhead ? "76%" : `${roadDepthY / 320 * 100}%`,
      }}
    >
      <div
        className="absolute inset-0 border-x-2 border-[#FFF8DF]"
        style={{
          background: "repeating-conic-gradient(#102C29 0 25%, #FFF8DF 0 50%) center / 10px 10px",
        }}
      />
      <div className="absolute inset-y-0 left-1/2 -ml-px w-0.5 bg-[#FFC545]" />

      <div
        className="absolute left-1/2 -ml-1.5 w-3 border-x-2 border-[#071A17] bg-[#24594B]"
        style={overhead
          ? { top: "-6px", height: "28px" }
          : { bottom: "100%", height: `${mastHeight / roadDepthY * 100}%` }}
      >
        <div className="absolute inset-y-0 left-0.5 w-1 bg-[#F2C94C]" />
        <div className="absolute -bottom-1 -left-2 h-2 w-6 rounded-sm border-2 border-[#071A17] bg-[#F2C94C]" />
        <svg
          className="absolute left-1/2 top-0 -ml-[76px]"
          width="152" height="28" viewBox="0 0 152 28"
        >
          <path fill="#071A17" d="M8 0H147L152 5L144 28H5L0 23Z" />
          <path fill="#18493D" d="M10 2H146L140 21H4Z" />
          <path fill="#F2C94C" d="M10 2H42L34 23H3ZM39 23H144L143 25H38Z" />
          <path fill="#9BE0CA" d="M46 2H49L42 20H39Z" />
          <path fill="#FFF8DF" d="M115 5H120V10H115ZM125 5H130V10H125ZM135 5H140V10H135ZM120 10H125V15H120ZM130 10H135V15H130ZM115 15H120V20H115ZM125 15H130V20H125ZM135 15H140V20H135Z" />
          <g fontSize="12" fontWeight="900" textAnchor="middle">
            <text x="22" y="17" fontStyle="italic" fill="#071A17">CS</text>
            <text x="80" y="17" className="uppercase" letterSpacing="1.1" fill="#FFF8DF">Arrivée</text>
          </g>
        </svg>
      </div>

      <svg
        className="absolute left-1/2 top-full -ml-8 -mt-1"
        width="64" height="16" viewBox="0 0 64 16"
      >
        <path fill="#071A17" d="M0 5H20V0H44V5H64L60 16H4Z" />
        <path fill="#F2C94C" d="M23 2H41V6H23ZM29 8H35V13H29Z" />
        <path fill="#9BE0CA" d="M7 7H12L15 10L12 13H7L10 10ZM16 7H21L24 10L21 13H16L19 10ZM40 7H45L48 10L45 13H40L43 10ZM49 7H54L57 10L54 13H49L52 10Z" />
      </svg>
    </div>
  );
});
