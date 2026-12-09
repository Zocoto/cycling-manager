import type {
  SecondarySponsorIdentity,
  SecondarySponsorLogoPlacement,
} from "@/lib/game/secondary-sponsor";

import { SecondarySponsorLogo } from "./secondary-sponsor-logo";

export function SecondarySponsorJerseyOverlay({
  sponsor,
  placement,
}: {
  sponsor?: SecondarySponsorIdentity | null;
  placement?: SecondarySponsorLogoPlacement | null;
}) {
  if (!sponsor || !placement) return null;

  return (
    <span
      data-secondary-sponsor-logo="true"
      className="pointer-events-none absolute z-10 w-[34%] origin-center"
      style={{
        left: `${placement.xPercent}%`,
        top: `${placement.yPercent}%`,
        transform: `translate(-50%, -50%) rotate(${placement.rotationDegrees}deg) scale(${placement.scale})`,
      }}
    >
      <SecondarySponsorLogo sponsor={sponsor} colorMode={placement.colorMode} />
    </span>
  );
}
