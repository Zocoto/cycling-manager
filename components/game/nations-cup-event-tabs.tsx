"use client";

import { useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import { getRaceResultsHref } from "@/lib/game/race-live";
import { getNationsCupEventAction, getNationsCupEventPhase, NATIONS_CUP_PHASE_LABELS } from "@/lib/game/nations-cup-story";

import Link from "@/components/ui/app-link";

type NationsCupEventTab = {
  id: string;
  slug: string;
  hrefSlug: string;
  name: string;
  profileType: string;
  status: string;
  raceStatus?: string;
  departureAt?: string | null;
  distanceKm?: number | null;
};

export function NationsCupEventTabs({
  events,
  olympic = false,
  nowIso = "",
}: {
  events: NationsCupEventTab[];
  olympic?: boolean;
  nowIso?: string;
}) {
  const { locale } = useLocale();
  const [selectedSlug, setSelectedSlug] = useState(events[0]?.slug ?? "");
  const selectedEvent =
    events.find((event) => event.slug === selectedSlug) ?? events[0];

  if (!selectedEvent) return null;
  const phase = getNationsCupEventPhase({ ...selectedEvent, status: selectedEvent.raceStatus ?? selectedEvent.status }, nowIso);
  const action = getNationsCupEventAction(selectedEvent, nowIso);
  const departure = selectedEvent.departureAt ? new Date(selectedEvent.departureAt) : null;
  const dateTime = departure && Number.isFinite(departure.getTime())
    ? new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(departure)
    : null;

  return (
    <section
      className="mt-7 overflow-hidden rounded-[2rem] border border-[#315B3E]/12 bg-white shadow-[0_16px_45px_rgba(19,60,46,0.07)]"
      aria-labelledby="nations-cup-events-title"
    >
      <div className="border-b border-[#315B3E]/10 px-5 py-5 sm:px-7">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
          Programme complet
        </p>
        <h2
          id="nations-cup-events-title"
          className="mt-1 text-2xl font-black text-[#183F37]"
        >
          {olympic ? "Les deux épreuves" : "Les cinq épreuves"}
        </h2>
        <div
          className="mt-4 flex gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label={olympic ? "Épreuves des Jeux quadriennaux" : "Épreuves de la Nations Cup"}
        >
          {events.map((event) => {
            const selected = event.slug === selectedEvent.slug;
            return (
              <button
                key={event.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`nations-cup-panel-${event.slug}`}
                onClick={() => setSelectedSlug(event.slug)}
                className={`min-h-10 shrink-0 rounded-full border px-4 py-2 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951] ${
                  selected
                    ? "border-[#176951] bg-[#176951] text-white"
                    : "border-[#315B3E]/15 bg-[#F3F8F5] text-[#315B3E] hover:border-[#176951]/45"
                }`}
              >
                {event.name}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`nations-cup-panel-${selectedEvent.slug}`}
        role="tabpanel"
        className="grid gap-5 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
      >
        <div>
          <p className="text-xs font-black uppercase tracking-[0.14em] text-[#278B70]">
            {formatProfile(selectedEvent.profileType)}
          </p>
          <h3 className="mt-2 text-2xl font-black text-[#183F37]">
            {olympic ? "Jeux quadriennaux" : "Nations Cup"} · {selectedEvent.name}
          </h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#397A67]">
            {dateTime ? <time dateTime={selectedEvent.departureAt ?? undefined}>{dateTime} · Heure de Paris</time> : null}
            {selectedEvent.distanceKm ? <span>{selectedEvent.distanceKm} km</span> : null}
            <span className={`rounded-full px-2 py-1 text-[10px] font-black ${phase === "live" ? "bg-[#FFF0CA] text-[#8A6810]" : "bg-[#EAF5F0] text-[#176951]"}`}>{NATIONS_CUP_PHASE_LABELS[phase]}</span>
          </div>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#60756E]">
            {olympic ? selectedEvent.profileType === "time_trial"
              ? "J24 à 14 h · 36 km contre le chrono. Jusqu’à 100 nations et 120 partants : 2 places pour les 20 premières nations, puis 1 jusqu’au 100e rang. Convocations distinctes de la course en ligne."
              : "J24 à 18 h. Un seul peloton mondial, sans divisions : jusqu’à 8, 4 ou 2 coureurs par nation invitée, dans la limite de 220. Montagne, vallons et pavés précèdent un final plat."
              : "Une sélection différente par nation. Cette épreuve compte dans le classement cumulé de la Nations Cup."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:justify-end">
        <Link
          href={action.href}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#176951] px-5 text-xs font-black uppercase tracking-[0.1em] text-white transition hover:bg-[#0B302B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176951]"
        >
          {action.label}
        </Link>
        {phase === "completed" ? <Link href={getRaceResultsHref(selectedEvent.hrefSlug, 1)} className="inline-flex min-h-10 items-center px-2 text-xs font-black text-[#176951] hover:underline">Lire les résultats</Link> : null}
        </div>
      </div>
    </section>
  );
}

function formatProfile(profileType: string): string {
  const labels: Record<string, string> = {
    mountain: "Montagne",
    hilly: "Vallons",
    sprint: "Plaine",
    cobbles: "Pavés",
    time_trial: "Contre-la-montre",
  };
  return labels[profileType] ?? "Profil mixte";
}
