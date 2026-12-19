import Image from "next/image";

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
  miniature = false,
  className = "h-8 w-7",
}: {
  identity?: RaceResultRiderIdentity | null;
  teamName: string;
  miniature?: boolean;
  className?: string;
}) {
  const jersey = identity ? getTeamJersey(identity) : null;
  // Use the kit's existing vector design for repeated rows. Only the leader
  // needs a full sponsor image, regardless of the number of teams in the race.
  const imagePath = miniature ? null : getPublicJerseyImagePath(jersey?.imagePath);

  return (
    <span
      role="img"
      aria-label={jersey ? `Maillot de ${teamName}` : `Maillot indisponible : ${teamName}`}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      {imagePath ? (
        <Image
          src={imagePath}
          alt=""
          width={28}
          height={32}
          sizes="28px"
          loading="lazy"
          decoding="async"
          unoptimized
          draggable={false}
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

function getPublicJerseyImagePath(value: string | undefined): string | null {
  // Only reuse an existing public image. Never turn rider/team IDs into an
  // image API request or fetch an arbitrary URL found in a historical payload.
  const path = value?.trim();
  return path && /^\/images\/(?!.*(?:\.\.|\\))[^?#]+\.(?:webp|png|jpe?g|avif|svg)(?:\?[^#]*)?$/i.test(path)
    ? path
    : null;
}
