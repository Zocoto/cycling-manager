"use client";

import Image from "next/image";

import Link from "@/components/public/public-link";

import { appConfig } from "../../lib/app-config";
import { useLocale } from "@/components/i18n/locale-provider";
import { WheelLogo } from "../ui/wheel-logo";

export function PublicFooter({ activeVersion = appConfig.version }: { activeVersion?: string }) {
  const currentYear = new Date().getFullYear();
  const { locale } = useLocale();
  const isEnglish = locale === "en";

  return (
    <footer className="relative overflow-hidden border-t border-[#78947D]/25 bg-[#071A17]">
      <MountainFooter />

      <div className="relative mx-auto max-w-375 px-5 py-10 sm:px-8">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-[1.2fr_0.65fr_0.7fr_0.95fr]">
          <div>
            <div className="flex items-center gap-3">
              <WheelLogo className="h-8 w-8" />

              <div>
                <p className="text-lg font-extrabold text-[#FFFDF4]">
                  {appConfig.name}
                </p>

                <p className="mt-1 text-xs uppercase tracking-[0.2em] text-[#F2C94C]">
                  {isEnglish ? "Become a sports director" : "Devenez directeur sportif"}
                </p>
              </div>
            </div>

            <p className="mt-5 max-w-md text-sm leading-6 text-[#D6DFD2]">
              {isEnglish
                ? "Build your team, prepare your races and write your own story in the peloton."
                : "Construisez votre équipe, préparez vos courses et écrivez votre propre histoire dans le peloton."}
            </p>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#F2C94C]">
              Navigation
            </p>

            <div className="mt-4 flex flex-col gap-3 text-sm text-[#D6DFD2]">
              <Link
                href="/"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "Home" : "Accueil"}
              </Link>

              <Link
                href="/guide"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                Guide
              </Link>

              <Link
                href="/nouveautes"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "News" : "Actualités"}
              </Link>

              <Link
                href="/a-propos"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "About" : "À propos"}
              </Link>

              <Link
                href="/connexion"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "Log in" : "Connexion"}
              </Link>
              <Link href="/presse" className="w-fit transition hover:text-[#F2C94C]">
                {isEnglish ? "Press & creators" : "Presse et créateurs"}
              </Link>
              <Link
                href="/conditions-utilisation"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "Terms of use" : "Conditions d’utilisation"}
              </Link>
              <Link
                href="/confidentialite"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "Privacy" : "Confidentialité"}
              </Link>
              <Link
                href="/mentions-legales"
                className="w-fit transition hover:text-[#F2C94C]"
              >
                {isEnglish ? "Legal notice" : "Mentions légales"}
              </Link>
            </div>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#F2C94C]">
              {isEnglish ? "Development" : "Développement"}
            </p>

            <p className="mt-4 text-sm leading-6 text-[#D6DFD2]">
              Version {activeVersion} ·{" "}
              {isEnglish ? "Beta" : appConfig.releaseChannel}
              <br />
              {isEnglish ? "Project in active development" : "Projet en développement actif"}
            </p>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#F2C94C]">
              {isEnglish ? "Community" : "Communauté"}
            </p>

            <div className="mt-4 flex flex-col gap-3">
              <SocialLink
                href={appConfig.discordUrl}
                label="Discord Cyclo Stratège"
                description={
                  isEnglish ? "Join the official server" : "Rejoindre le serveur officiel"
                }
                badge={isEnglish ? "News & support" : "Actus & entraide"}
                iconSrc="/images/social/discord-symbol.svg"
                iconAlt=""
                iconClassName="h-5 w-7"
                featured
              />
              <SocialLink
                href={appConfig.instagramUrl}
                label="Instagram"
                description={appConfig.instagramHandle}
                iconSrc="/images/social/instagram-glyph.svg"
                iconAlt=""
                iconClassName="h-7 w-7"
              />
            </div>
          </div>
        </div>

        <div className="mt-9 flex flex-col gap-3 border-t border-[#78947D]/20 pt-6 text-xs text-[#AFC0B1] sm:flex-row sm:items-center sm:justify-between">
          <p>© {currentYear} Cyclo Stratège</p>

          <p className="uppercase tracking-[0.26em] text-[#D9C978]">
            {isEnglish
              ? "Your journey · Your team · Your story"
              : "Votre voyage · Votre équipe · Votre histoire"}
          </p>
        </div>
      </div>
    </footer>
  );
}

function SocialLink({
  href,
  label,
  description,
  iconSrc,
  iconAlt,
  iconClassName,
  badge,
  featured = false,
}: {
  href: string;
  label: string;
  description: string;
  iconSrc: string;
  iconAlt: string;
  iconClassName: string;
  badge?: string;
  featured?: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`${label} — ${description}`}
      className={`group relative flex min-h-14 items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2.5 transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CCF9C] ${
        featured
          ? "border-[#7CCF9C]/35 bg-gradient-to-br from-[#7CCF9C]/15 to-white/[0.04] hover:border-[#7CCF9C]/65 hover:from-[#7CCF9C]/20"
          : "border-white/10 bg-white/[0.04] hover:border-[#7CCF9C]/45 hover:bg-white/[0.075]"
      }`}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] shadow-inner">
        <Image
          src={iconSrc}
          alt={iconAlt}
          width={32}
          height={32}
          className={iconClassName}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold text-[#FFFDF4]">
          {label}
        </span>
        <span className="mt-0.5 block truncate text-[11px] font-semibold text-[#AFC0B1]">
          {description}
        </span>
        {badge ? (
          <span className="mt-1.5 inline-flex rounded-full border border-[#7CCF9C]/25 bg-[#7CCF9C]/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.12em] text-[#A9E2BB]">
            {badge}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className="text-sm font-black text-[#7CCF9C] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
      >
        ↗
      </span>
    </a>
  );
}
function MountainFooter() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 230"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full opacity-[0.10]"
    >
      <path
        d="M0 190 L155 115 L275 170 L420 70 L575 180 L735 100 L910 185 L1075 80 L1235 165 L1440 95 L1440 230 L0 230 Z"
        fill="#7CCF9C"
      />

      <path
        d="M0 210 L210 160 L345 205 L510 135 L675 210 L850 160 L1020 215 L1205 140 L1440 205"
        fill="none"
        stroke="#F2C94C"
        strokeDasharray="15 14"
        strokeWidth="2"
      />
    </svg>
  );
}
