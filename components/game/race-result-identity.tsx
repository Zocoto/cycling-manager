import Image from "next/image";
import { useState } from "react";

import type { AmateurJerseyConfig } from "@/lib/amateur-team";
import type { RaceResultRiderIdentity } from "@/lib/game/race-result-identity";
import { getTeamKitPattern, getTeamMonogram } from "@/lib/game/race-visuals";
import {
  createAmateurRiderJersey,
  type RiderJerseyAppearance,
} from "@/lib/rider-jersey";

import { AmateurTeamJersey } from "./amateur-team-jersey";
import { NationalFederationJersey } from "./national-federation-jersey";
import { RiderAvatar } from "./rider-avatar";

export function RaceResultRiderAvatar({
  identity,
  riderId,
  riderName,
  className = "h-8 w-8",
}: {
  identity?: RaceResultRiderIdentity | null;
  riderId: string;
  riderName: string;
  className?: string;
}) {
  if (!identity || identity.id !== riderId) {
    return (
      <span
        role="img"
        aria-label={`Portrait indisponible : ${riderName}`}
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[#315B3E]/15 bg-[#EAF2ED] text-[10px] font-black text-[#48665F] ${className}`}
      >
        {getTeamMonogram(riderName)}
      </span>
    );
  }

  return (
    <RiderAvatar
      riderId={riderId}
      profileKey={identity.avatarProfileKey}
      seed={identity.avatarSeed}
      age={identity.age}
      jersey={getTeamJersey(identity)}
      label={`Portrait de ${riderName}`}
      renderMode="compact"
      className={className}
    />
  );
}

export function RaceResultTeamJersey({
  identity,
  teamName,
  className = "h-8 w-7",
}: {
  identity?: RaceResultRiderIdentity | null;
  teamName: string;
  className?: string;
}) {
  const jersey = identity ? getTeamJersey(identity) : null;
  const imagePath = getResultJerseyThumbnail(jersey?.imagePath);
  const [unavailable, setUnavailable] = useState<string | null>(null);

  return (
    <span
      role="img"
      aria-label={jersey ? `Maillot de ${teamName}` : `Maillot indisponible : ${teamName}`}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      {imagePath && unavailable !== imagePath ? (
        <Image
          src={imagePath}
          alt=""
          width={72}
          height={90}
          loading="lazy"
          decoding="async"
          unoptimized
          draggable={false}
          onError={() => setUnavailable(imagePath)}
          className="h-full w-full select-none object-contain"
        />
      ) : jersey?.countryCode && (jersey.status === "national-team" || jersey.status === "national-champion") ? (
        <span aria-hidden="true" className="contents">
          <NationalFederationJersey
            countryCode={jersey.countryCode}
            countryName={teamName}
            kind={jersey.status === "national-team" ? "national_team" : "national_champion"}
            design={jersey.nationalDesign}
            className="h-full w-full"
          />
        </span>
      ) : jersey ? (
        <span aria-hidden="true" className="contents">
          <AmateurTeamJersey
            jersey={toAmateurJersey(jersey)}
            className="h-full w-full"
          />
        </span>
      ) : (
        <span aria-hidden="true" className="inline-flex h-full w-full items-center justify-center rounded-md bg-[#EAF2ED] text-[9px] font-black text-[#688176]">
          {getTeamMonogram(teamName)}
        </span>
      )}
    </span>
  );
}

function getTeamJersey(identity: RaceResultRiderIdentity): RiderJerseyAppearance {
  if (identity.teamJersey) return identity.teamJersey;
  const pattern = getTeamKitPattern(identity.teamId);
  return createAmateurRiderJersey({
    primaryColor: identity.teamPrimaryColor,
    secondaryColor: identity.teamSecondaryColor,
    accentColor: "#F2C94C",
    pattern: pattern === "center_stripe" ? "classic" : pattern === "halves" ? "split" : pattern,
  });
}

function toAmateurJersey(jersey: RiderJerseyAppearance): AmateurJerseyConfig {
  return {
    primaryColor: jersey.primaryColor,
    secondaryColor: jersey.secondaryColor,
    accentColor: jersey.accentColor,
    pattern: jersey.pattern === "center" || jersey.pattern === "solid" ? "classic" : jersey.pattern,
  };
}

function getResultJerseyThumbnail(value: string | undefined): string | null {
  // Keep the team's exact style and artwork revision. Every occurrence uses
  // the same static file, including the leader above the standings.
  const match = value?.trim().match(
    /^\/images\/sponsors\/([a-z0-9-]+\/jersey-(?:classic|modern|bold)(?:-v[0-9]+)?\.webp)(?:\?[^#]*)?$/,
  );
  return match ? `/images/sponsor-mini/${match[1]}` : null;
}
