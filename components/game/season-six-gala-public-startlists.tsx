"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { GALA_S6_COURSES } from "@/lib/game/season-six-gala";
import type {
  SeasonSixGalaPublicStartlists as PublicStartlists,
  SeasonSixGalaPublicTeam,
} from "@/lib/game/season-six-gala-public-startlists";
import { AmateurTeamJersey } from "./amateur-team-jersey";
import styles from "./season-six-gala-public-startlists.module.css";

function Retry() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <div className={styles.retry} role="alert">
    <p>Les listes de départ sont temporairement indisponibles. Vos inscriptions restent enregistrées.</p>
    <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      {pending ? "Actualisation…" : "Réessayer"}
    </button>
  </div>;
}

function Course({ name, teams }: { name: string; teams: SeasonSixGalaPublicTeam[] }) {
  const [expanded, setExpanded] = useState(false);
  return <details className={styles.course} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>
      <strong>{name}</strong>
      <span>{teams.length === 1 ? "1 équipe" : `${teams.length} équipes`}</span>
    </summary>
    {expanded && (teams.length ? (
      <ul className={styles.teams} aria-label={`Équipes inscrites à l’épreuve ${name}`}>
        {teams.map(team => {
          const label = team.identityReady && team.futureName ? team.futureName : team.name;
          return <li key={team.teamId}>
            <Link href={`/jeu/equipes/${team.teamId}`} prefetch={false} className={styles.team}>
              {team.jersey.kind === "sponsor"
                ? <Image src={team.jersey.imagePath} alt="" width={36} height={45} unoptimized loading="lazy"
                    decoding="async" className={styles.jersey} />
                : <AmateurTeamJersey jersey={team.jersey.jersey} teamName={label} className={styles.jersey} />}
              <span>{label}
                <small>{team.riders.length} coureurs{!team.identityReady && " · Identité S7 à confirmer"}</small>
              </span>
            </Link>
            <ol className={styles.riders} aria-label={`Coureurs de ${label}`}>
              {team.riders.map(rider => <li key={rider.riderId}>
                <Link href={`/jeu/coureurs/${rider.riderId}`} prefetch={false}>{rider.firstName} {rider.lastName}</Link>
              </li>)}
            </ol>
          </li>;
        })}
      </ul>
    ) : <p className={styles.empty}>Aucune équipe inscrite pour cette épreuve.</p>)}
  </details>;
}

export function SeasonSixGalaPublicStartlists({ startlists }: { startlists: PublicStartlists | null }) {
  const total = new Set(startlists?.courses.flatMap(course => course.teams.map(team => team.teamId))).size;
  return <section className={styles.board} id="startlists-gala-s6" aria-labelledby="gala-s6-entrants">
    <div className={styles.heading}>
      <h2 id="gala-s6-entrants">Les engagés du gala</h2>
      {startlists && <span>{total === 1 ? "1 équipe inscrite" : `${total} équipes inscrites`}</span>}
    </div>
    {!startlists ? <Retry /> : <>
      <p>Ouvrez une épreuve pour découvrir les compositions validées et les maillots de la saison 7.</p>
      <div className={styles.programs}>
        {(["pro-tour", "continental"] as const).map(program =>
          <div key={program}>
            <h3>{program === "pro-tour" ? "Pro Tour" : "Continental"}</h3>
            {GALA_S6_COURSES.filter(course => course.program === program).map(({ id, name }) =>
              <Course key={id} name={name} teams={startlists.courses.find(course => course.eventKey === id)?.teams ?? []} />
            )}
          </div>
        )}
      </div>
    </>}
  </section>;
}
