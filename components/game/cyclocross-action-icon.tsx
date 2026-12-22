import type { OrderAction } from "./cyclocross-model";

// Original side-view silhouettes. The hands, saddle and pedals stay aligned
// with the frame as riders get out of the saddle or tuck for the finish.
function Cyclist({ stance = "seated" }: { stance?: "seated" | "standing" | "tucked" }) {
  const high = stance === "standing";
  const low = stance === "tucked";
  return <>
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth="1.85">
        <circle cx="9" cy="27" r="7.5" />
        <circle cx="33" cy="27" r="7.5" />
      </g>
      <path d="M9 27h12l9-10H16l-7 10Zm12 0-6-13m-3 0h5m16 13-4-12h3q3 1 0 3"
        strokeWidth="1.5" />
      <path d={high ? "M17 11l1 9-4 5h2" : "M15 14l4 4-2 6h2"} opacity=".62" strokeWidth="3.1" />
      <path d={high ? "M17 11l7 8-2 11h2" : "M15 14l9 5-2 11h2"} strokeWidth="3.4" />
      <path d={high ? "M25 5l1 6 6 4" : low ? "M27 10l-2 4 7 1" : "M24 7l2 6 6 2"}
        strokeWidth="2.8" />
    </g>
    <g fill="currentColor">
      <path d={high ? "M14 10q5-8 12-7l.4 4-8 7-4-.6Z" : low
        ? "M12 12q5-7 16-4l-1 5-8 1-3 3-4-2Z" : "M12 13q3-6 10-8l3 1v4l-7 5-3 2-3-1Z"} />
      <g transform={high ? "translate(30 4)" : low ? "translate(32 9)" : "translate(29 6)"}>
        <circle r="3.1" />
        <path d="M-5-1Q1-7 4 0Z" />
      </g>
    </g>
  </>;
}

export function CxActionIcon({ action }: { action: OrderAction | "auto" }) {
  const paired = action === "respond" || action === "follow";
  const high = action === "attack" || action === "respond";
  const low = action === "sprint" || action === "solo";
  return <svg viewBox="0 0 60 38" width="56" height="36" aria-hidden="true" focusable="false">
    {paired && <g transform="translate(24 4) scale(.85)" opacity=".42">
      <Cyclist stance={high ? "standing" : "seated"} />
    </g>}
    <g transform={paired ? "translate(0 6) scale(.89)" : action === "sprint" ? "translate(4 1)" :
      action === "manage" ? "translate(9 1)" : "translate(17 1)"}>
      <Cyclist stance={high ? "standing" : low ? "tucked" : "seated"} />
    </g>
    <g fill="var(--mark)">
      {action === "attack" && <path d="M13 3 2 21h7L6 35l16-21h-9l7-11Z" />}
      {action === "protect" && <path fillRule="evenodd" d="M1 8 11 4l10 4v7q0 8-10 13Q1 23 1 15Zm4 7 5 5 8-9-2-2-6 7-3-3Z" />}
      {action === "sprint" && <path d="M45 3h14v14H45Z M46 4v4h4V4Zm8 0v4h4V4Zm-4 4v4h4V8Zm-4 4v4h4v-4Zm8 0v4h4v-4Z"
        fillRule="evenodd" />}
    </g>
    <g fill="none" stroke="var(--mark)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3">
      {action === "auto" && <path d="M19 11a9 9 0 1 0 0 10M19 4v7h-7" />}
      {action === "manage" && <path d="M10 10H4v22h6m40-22h6v22h-6" />}
      {action === "pull" && <path d="M4 13h16l-5-5m5 5-5 5m0 7H3l5-5m-5 5 5 5" />}
      {action === "solo" && <path d="M4 10h17M1 17h14M6 24h6" />}
      {action === "follow" && <path d="M5 8h13l-4-4m4 4-4 4" />}
      {action === "respond" && <path d="M3 16 14 5H6m8 0v8" />}
      {action === "sprint" && <path d="M45 4v28M2 12h10M4 17h5" />}
    </g>
  </svg>;
}
