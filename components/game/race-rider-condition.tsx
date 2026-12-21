"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { RACE_ROLE_LABELS, type RiderSimulationInput } from "@/lib/game/race-simulation";
import { SideRaceCyclist } from "./race-cyclist-detailed";
import { formatTourWear } from "@/lib/game/race-rider-condition";

type RiderAnchor = {
  anchor: HTMLButtonElement;
  riderId: string;
  triggerId: string;
};

type InspectedRider = RiderAnchor & { pinned: boolean };

const RaceRiderConditionContext = createContext<{
  activeTriggerId: string | undefined;
  panelId: string;
  inspect: (target: RiderAnchor, pin: boolean) => void;
  scheduleClose: (triggerId: string) => void;
} | null>(null);

export function RaceRiderConditionProvider({
  riderById,
  getRiderEnergy,
  getRiderTourWear,
  children,
}: {
  riderById: ReadonlyMap<string, RiderSimulationInput>;
  getRiderEnergy?: (riderId: string) => number | undefined;
  getRiderTourWear?: (riderId: string) => number | undefined;
  children: ReactNode;
}) {
  const [inspected, setInspected] = useState<InspectedRider | null>(null);
  const panelId = useId();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const close = useCallback(() => {
    cancelClose();
    setInspected(null);
  }, [cancelClose]);

  const inspect = useCallback((target: RiderAnchor, pin: boolean) => {
    cancelClose();
    setInspected((previous) => {
      if (pin && previous?.pinned && previous.triggerId === target.triggerId) return null;
      if (!pin && previous?.pinned) return previous;
      return { ...target, pinned: pin };
    });
  }, [cancelClose]);

  const scheduleClose = useCallback((triggerId: string) => {
    cancelClose();
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setInspected((previous) =>
        previous?.triggerId === triggerId && !previous.pinned ? null : previous,
      );
    }, 140);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  const activeTriggerId = inspected?.triggerId;
  const context = useMemo(() => ({
    activeTriggerId,
    panelId,
    inspect,
    scheduleClose,
  }), [activeTriggerId, panelId, inspect, scheduleClose]);
  const rider = inspected ? riderById.get(inspected.riderId) : undefined;

  return (
    <RaceRiderConditionContext.Provider value={context}>
      {children}
      {rider && inspected && typeof document !== "undefined" ? createPortal(
        <RaceRiderConditionCard
          id={panelId}
          inspected={inspected}
          rider={rider}
          energy={getRiderEnergy?.(rider.id)}
          wearAtCheckpoint={getRiderTourWear?.(rider.id)}
          onClose={close}
          onPointerEnter={cancelClose}
          onPointerLeave={() => scheduleClose(inspected.triggerId)}
        />,
        document.body,
      ) : null}
    </RaceRiderConditionContext.Provider>
  );
}

export function RaceRiderConditionTrigger({ rider, className, children }: {
  rider: Pick<RiderSimulationInput, "id" | "name">;
  className?: string;
  children: ReactNode;
}) {
  const context = useContext(RaceRiderConditionContext);
  const triggerId = useId();

  if (!context) return children;

  const open = context.activeTriggerId === triggerId;
  function target(anchor: HTMLButtonElement): RiderAnchor {
    return { anchor, riderId: rider.id, triggerId };
  }

  return (
    <button
      type="button"
      data-race-rider-condition-trigger={rider.id}
      aria-label={`Voir la forme de ${rider.name}`}
      aria-expanded={open}
      aria-controls={open ? context.panelId : undefined}
      title=""
      onClick={(event) => context.inspect(target(event.currentTarget), true)}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") context.inspect(target(event.currentTarget), false);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") context.scheduleClose(triggerId);
      }}
      className={`cursor-pointer touch-manipulation rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#72D4B7] [&_svg]:pointer-events-none ${className ?? ""}`}
    >
      {children}
    </button>
  );
}

function RaceRiderConditionCard({
  id,
  inspected,
  rider,
  energy,
  wearAtCheckpoint,
  onClose,
  onPointerEnter,
  onPointerLeave,
}: {
  id: string;
  inspected: InspectedRider;
  rider: RiderSimulationInput;
  energy: number | undefined;
  wearAtCheckpoint: number | undefined;
  onClose: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { anchor } = inspected;
  const showEnergy = energy !== undefined && Number.isFinite(energy);
  const showForm = Number.isFinite(rider.form);
  const tourWear = rider.tourWear;
  const showWearAtCheckpoint = wearAtCheckpoint !== undefined;

  useLayoutEffect(() => {
    function placeCard() {
      if (!anchor.isConnected) { onClose(); return; }
      const panel = panelRef.current;
      if (!panel) return;

      const margin = 12;
      const gap = 6;
      const rect = anchor.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel;
      const desiredLeft = rect.left + (rect.width - width) / 2;
      const below = rect.bottom + gap;
      const maxTop = window.innerHeight - height - margin;
      const desiredTop = below <= maxTop ? below : rect.top - height - gap;
      panel.style.left = `${Math.max(margin, Math.min(window.innerWidth - width - margin, desiredLeft))}px`;
      panel.style.top = `${Math.max(margin, Math.min(maxTop, desiredTop))}px`;
    }

    placeCard();
    window.addEventListener("resize", placeCard);
    window.addEventListener("scroll", placeCard, true);
    return () => {
      window.removeEventListener("resize", placeCard);
      window.removeEventListener("scroll", placeCard, true);
    };
  }, [anchor, onClose, rider.name, rider.teamName, showEnergy, showForm, tourWear, showWearAtCheckpoint]);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !anchor.contains(event.target) && !panelRef.current?.contains(event.target)) {
        onClose();
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        if (panelRef.current?.contains(document.activeElement)) anchor.focus({ preventScroll: true });
      }
    }

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchor, onClose]);

  return (
    <div
      ref={panelRef}
      id={id}
      aria-labelledby={`${id}-name`}
      role="region"
      data-race-rider-condition-card={rider.id}
      onPointerEnter={onPointerEnter}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") onPointerLeave();
      }}
      className="fixed z-[110] max-h-[calc(100dvh-24px)] w-[min(19rem,calc(100vw-24px))] overflow-auto rounded-xl border border-[#72D4B7]/30 bg-[#102B25] p-3 text-left text-[#EAF5F0] shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div aria-hidden="true" className="shrink-0 rounded-lg bg-gradient-to-br from-[#d6eee0] to-[#84b8a8] p-1">
          <SideRaceCyclist rider={rider} className="h-14 w-[5.5rem]" isMoving={false} />
        </div>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p id={`${id}-name`} className="text-sm font-black">{rider.name}</p>
          <p className="text-xs text-[#C3D9D0]">{rider.teamName}</p>
          <p className="mt-1 text-[11px] font-bold text-[#F2C94C]">{RACE_ROLE_LABELS[rider.role]}</p>
        </div>
        <button
          type="button"
          aria-label="Fermer la fiche du coureur"
          onClick={() => {
            onClose();
            anchor.focus({ preventScroll: true });
          }}
          className="-mr-1 -mt-1 grid size-8 shrink-0 self-start place-items-center rounded-lg text-lg leading-none text-[#CCE1D8] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#72D4B7]"
        >
          ×
        </button>
      </div>
      <div className="mt-3 space-y-2">
        {showForm ? (
          <ConditionGauge label="Forme au départ" value={rider.form} fill="bg-[#72D4B7]" />
        ) : (
          <p className="text-xs font-semibold text-[#AFC6BB]">Forme au départ indisponible</p>
        )}
        {tourWear ? (
          <ConditionGauge
            label={showWearAtCheckpoint ? "Usure au dernier pointage" : "Usure au départ"}
            value={wearAtCheckpoint ?? tourWear.value}
            wearLimit={tourWear.limit}
            fill="bg-[#FF9EA6]"
          />
        ) : null}
        {showEnergy ? (
          <div>
            <ConditionGauge label="Énergie restante" value={energy} fill="bg-[#F2C94C]" />
            <p className="mt-1 text-[10px] text-[#AFC6BB]">Au dernier pointage</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ConditionGauge({ label, value, fill, wearLimit }: {
  label: string;
  value: number;
  fill: string;
  wearLimit?: 100 | 110;
}) {
  const percent = Math.min(100, Math.max(0, Math.round(value * 100 / (wearLimit ?? 100))));
  const displayValue = wearLimit
    ? formatTourWear({ value, limit: wearLimit })
    : `${percent} %`;

  return (
    <div>
      <div className="flex justify-between gap-2 text-xs font-semibold">
        <span className="text-[#CCE1D8]">{label}</span>
        <span className="whitespace-nowrap font-black tabular-nums">{displayValue}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
