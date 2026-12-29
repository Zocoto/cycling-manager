import Link from "@/components/ui/app-link";
import { SportingDirectorAvatar } from "./sporting-director-avatar";

type Props = {
  profileName: string;
  avatarKey?: string | null;
  frameKey?: "alpha_tester" | null;
};

export function DashboardAvatarShortcut({ profileName, avatarKey, frameKey }: Props) {
  const label = avatarKey ? "Modifier mon avatar" : "Créer mon avatar";
  return (
    <Link
      href="/jeu/directeur-sportif?editer=avatar"
      prefetch={false}
      aria-label={label}
      title={label}
      className="group/portrait relative isolate inline-flex shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] focus-visible:ring-offset-4 focus-visible:ring-offset-[#0B302B]"
    >
      {avatarKey ? (
        <SportingDirectorAvatar
          avatarKey={avatarKey}
          frameKey={frameKey}
          size="dashboard"
          label={`Avatar de ${profileName}`}
        />
      ) : (
        <span className="flex h-24 w-24 items-center justify-center rounded-full bg-[#42B99A] text-3xl font-black text-[#07302A] sm:h-32 sm:w-32 sm:text-4xl">
          {profileName.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "DS"}
        </span>
      )}
      <span
        aria-hidden="true"
        className="absolute right-0 top-0 z-30 grid size-8 place-items-center rounded-full bg-[#F2C94C] text-[#07302A] shadow-md ring-2 ring-[#0B302B] transition-colors group-hover/portrait:bg-[#FFE08B] group-focus-visible/portrait:bg-[#FFE08B] sm:size-9"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="size-[18px] sm:size-5">
          <path d="M9 12 18.5 2.9a1.86 1.86 0 0 1 2.6 2.6L13 16Z" />
          <path d="M8.8 13.6c-5.3.1-2.7 5.2-6.8 6.6 5.2 2.1 9.5.4 9.5-3.9Z" fill="currentColor" />
        </svg>
      </span>
    </Link>
  );
}
