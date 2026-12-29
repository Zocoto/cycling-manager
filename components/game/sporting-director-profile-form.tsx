"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";

import { useTutorial } from "@/components/tutorial/tutorial-provider";
import { updateSportingDirectorProfile } from "../../app/jeu/directeur-sportif/actions";
import {
  initialSportingDirectorProfileState,
  type SportingDirectorProfileField,
} from "../../app/jeu/directeur-sportif/profile-state";
import { CountrySelect, type CountryOption } from "./country-select";
import { SportingDirectorAvatar } from "./sporting-director-avatar";
import { SportingDirectorAvatarEditor } from "./sporting-director-avatar-editor";
import type { ChristmasAvatarItemId } from "@/lib/game/christmas-avatar";
import type { HalloweenAvatarItemId } from "@/lib/game/halloween-avatar";

type SportingDirectorProfileFormProps = {
  openAvatarEditor?: boolean;
  christmasWardrobe?: { owned: ChristmasAvatarItemId[]; selected: ChristmasAvatarItemId[] };
  halloweenWardrobe?: { owned: HalloweenAvatarItemId[]; selected: HalloweenAvatarItemId[] };
  countries: CountryOption[];
  initialDisplayName: string;
  initialCountryId: string | null;
  initialAvatarKey: string | null;
  initialAvatarFrameKey: "alpha_tester" | null;
  hasAlphaTesterTrophy: boolean;
  hasAssiduTrophy: boolean;
  hasHiddenSwitchbackTrophy: boolean;
  initialIsEmailVisible: boolean;
  patronOutfitUnlocked?: boolean;
  patronHatUnlocked?: boolean;
  sponsorAmbassadorOutfitUnlocked?: boolean;
  ambulancierOutfitUnlocked?: boolean;
  emergencyDoctorOutfitUnlocked?: boolean;
  inveteratePlayerOutfitUnlocked?: boolean;
  nightAuctionSkinUnlocked?: boolean;
  elPresidenteOutfitUnlocked?: boolean;
  galaFrameUnlocked?: boolean;
  galaMicrophoneUnlocked?: boolean;
  nationalFlagCountryCode?: string | null;
  unlockedCareerOutfits?: string[];
};

const profileFields: SportingDirectorProfileField[] = [
  "displayName",
  "avatarKey",
  "alphaTesterFrameEnabled",
  "countryId",
  "hideEmail",
];

export function SportingDirectorProfileForm({
  openAvatarEditor = false,
  halloweenWardrobe,
  christmasWardrobe,
  countries,
  initialDisplayName,
  initialCountryId,
  initialAvatarKey,
  initialAvatarFrameKey,
  hasAlphaTesterTrophy,
  hasAssiduTrophy,
  hasHiddenSwitchbackTrophy,
  initialIsEmailVisible,
  patronOutfitUnlocked = false,
  patronHatUnlocked = false,
  sponsorAmbassadorOutfitUnlocked = false,
  ambulancierOutfitUnlocked = false,
  emergencyDoctorOutfitUnlocked = false,
  inveteratePlayerOutfitUnlocked = false,
  nightAuctionSkinUnlocked = false,
  elPresidenteOutfitUnlocked = false,
  galaFrameUnlocked = false,
  galaMicrophoneUnlocked = false,
  nationalFlagCountryCode = null,
  unlockedCareerOutfits = [],
}: SportingDirectorProfileFormProps) {
  const [state, formAction, pending] = useActionState(
    updateSportingDirectorProfile,
    initialSportingDirectorProfileState,
  );

  const [selectedAvatarKey, setSelectedAvatarKey] = useState(
    initialAvatarKey ?? "",
  );
  const [selectedChristmasItems, setSelectedChristmasItems] = useState(christmasWardrobe?.selected ?? []);
  const [selectedHalloweenItems, setSelectedHalloweenItems] = useState(halloweenWardrobe?.selected ?? []);
  const [selectedAvatarFrameKey, setSelectedAvatarFrameKey] = useState<
    "alpha_tester" | null
  >(initialAvatarFrameKey);

  const [avatarEditor, setAvatarEditor] = useState<"shortcut" | "profile" | null>(
    openAvatarEditor ? "shortcut" : null,
  );
  const isAvatarModalOpen = avatarEditor !== null;
  const saveAvatarDirectly = avatarEditor === "shortcut" && Boolean(initialCountryId && initialAvatarKey);
  const [avatarFeedback, setAvatarFeedback] = useState(false);

  const [selectedCountryId, setSelectedCountryId] = useState(
    initialCountryId ?? "",
  );

  const [dismissedFields, setDismissedFields] = useState<
    SportingDirectorProfileField[]
  >([]);

  const autoAdvanceStartedRef = useRef(false);

  const { activeTutorial, nextStep } = useTutorial();

  const avatarModalCloseButtonRef = useRef<HTMLButtonElement>(null);

  const avatarModalTriggerRef = useRef<HTMLButtonElement>(null);

  const isCountryLocked = Boolean(initialCountryId);

  const hasSelectedAvatar = Boolean(selectedAvatarKey);

  const shouldHideEmailByDefault =
    !initialCountryId || !initialIsEmailVisible;

  const hasFieldErrors = profileFields.some((field) =>
    Boolean(state.fieldErrors[field]?.length),
  );

  const hasVisibleFieldErrors = profileFields.some(
    (field) =>
      Boolean(state.fieldErrors[field]?.length) &&
      !dismissedFields.includes(field),
  );

  const shouldShowStateMessage =
    Boolean(state.message) &&
    !pending &&
    (state.status !== "error" || !hasFieldErrors || hasVisibleFieldErrors);

  const tutorialStepKey =
    activeTutorial?.definition.steps[activeTutorial.currentStepIndex]?.key;

  useEffect(() => {
    if (state.status !== "success") {
      autoAdvanceStartedRef.current = false;
      return;
    }

    if (
      pending ||
      tutorialStepKey !== "profile-save" ||
      autoAdvanceStartedRef.current
    ) {
      return;
    }

    autoAdvanceStartedRef.current = true;
    void nextStep();
  }, [nextStep, pending, state.status, tutorialStepKey]);

  useEffect(() => {
    if (!isAvatarModalOpen) {
      return;
    }

    // Consume the shortcut once so a refresh after editing returns to the profile.
    const url = new URL(window.location.href);
    if (url.searchParams.get("editer") === "avatar") {
      url.searchParams.delete("editer");
      window.history.replaceState(null, "", url);
    }

    const previousOverflow = document.body.style.overflow;

    const triggerButton = avatarModalTriggerRef.current;

    document.body.style.overflow = "hidden";

    avatarModalCloseButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAvatarEditor(null);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;

      document.removeEventListener("keydown", handleKeyDown);

      if (triggerButton?.disabled) {
        triggerButton.closest("fieldset")?.focus();
      } else {
        triggerButton?.focus();
      }
    };
  }, [isAvatarModalOpen]);

  function dismissFieldError(field: SportingDirectorProfileField) {
    setDismissedFields((currentFields) => [
      ...new Set([...currentFields, field]),
    ]);
  }

  function getVisibleErrors(
    field: SportingDirectorProfileField,
  ): string[] | undefined {
    if (pending || dismissedFields.includes(field)) {
      return undefined;
    }

    return state.fieldErrors[field];
  }

  function selectAvatar(
    avatarKey: string,
    frameKey: "alpha_tester" | null,
    halloweenItems: HalloweenAvatarItemId[],
    christmasItems: ChristmasAvatarItemId[],
  ) {
    setSelectedAvatarKey(avatarKey);
    setSelectedHalloweenItems(halloweenItems);
    setSelectedChristmasItems(christmasItems);
    setSelectedAvatarFrameKey(frameKey);
    setAvatarEditor(null);
    setAvatarFeedback(saveAvatarDirectly);
    if (saveAvatarDirectly) {
      const data = new FormData();
      data.set("avatarOnly", "true");
      data.set("avatarKey", avatarKey);
      data.set("alphaTesterFrameEnabled", String(frameKey === "alpha_tester"));
      if (christmasWardrobe) data.set("christmasCosmetics", JSON.stringify(christmasItems));
      if (halloweenWardrobe) data.set("halloweenCosmetics", JSON.stringify(halloweenItems));
      setDismissedFields([]);
      startTransition(() => formAction(data));
      return;
    }
    dismissFieldError("avatarKey");
    dismissFieldError("alphaTesterFrameEnabled");
  }

  const displayNameErrors = getVisibleErrors("displayName");

  const avatarErrors = getVisibleErrors("avatarKey");

  const countryErrors = getVisibleErrors("countryId");

  const alphaTesterFrameErrors = getVisibleErrors("alphaTesterFrameEnabled");

  const hideEmailErrors = getVisibleErrors("hideEmail");

  return (
    <div data-tutorial-id="profile-form">
      {shouldShowStateMessage && !avatarFeedback ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            state.status === "success"
              ? "mb-6 rounded-xl border border-[#42CDA8]/45 bg-[#42CDA8]/12 px-4 py-4"
              : "mb-6 rounded-xl border border-[#F2C94C]/45 bg-[#F2C94C]/10 px-4 py-4"
          }
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={
                state.status === "success"
                  ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#42CDA8] font-black text-[#07302A]"
                  : "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2C94C] font-black text-[#071A17]"
              }
            >
              {state.status === "success" ? "✓" : "!"}
            </span>

            <div>
              <p
                className={
                  state.status === "success"
                    ? "text-sm font-bold text-[#176951]"
                    : "text-sm font-bold text-[#80640C]"
                }
              >
                {state.status === "success"
                  ? "Profil enregistré"
                  : "Enregistrement impossible"}
              </p>

              <p className="mt-1 text-sm leading-6 text-[#36554E]">
                {state.message}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <form
        action={formAction}
        onSubmit={() => {
          setDismissedFields([]);
          setAvatarFeedback(false);
        }}
        className="space-y-7"
      >
        <div>
          <label
            htmlFor="displayName"
            className="block text-sm font-bold text-[#183F37]"
          >
            Nom affiché du Directeur Sportif
          </label>

          <input
            id="displayName"
            name="displayName"
            type="text"
            defaultValue={initialDisplayName}
            autoComplete="nickname"
            required
            minLength={3}
            maxLength={30}
            disabled={pending}
            aria-invalid={Boolean(displayNameErrors?.length)}
            aria-describedby={
              displayNameErrors?.length
                ? "displayName-error"
                : "displayName-help"
            }
            onChange={() => dismissFieldError("displayName")}
            className="mt-2 min-h-12 w-full rounded-lg border border-[#315B3E]/25 bg-white px-4 text-[#082A2A] outline-none transition placeholder:text-[#789087] focus:border-[#42B99A] focus:ring-2 focus:ring-[#42B99A]/25 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-[#D5B13E] aria-invalid:ring-2 aria-invalid:ring-[#D5B13E]/20"
          />

          <p
            id="displayName-help"
            className="mt-2 text-xs leading-5 text-[#60756E]"
          >
            Ce nom sera visible dans l’univers de Cyclostratège. Votre
            identifiant public reste inchangé.
          </p>

          {displayNameErrors?.length ? (
            <div id="displayName-error">
              {displayNameErrors.map((error) => (
                <p
                  key={error}
                  className="mt-2 text-sm font-semibold text-[#80640C]"
                >
                  {error}
                </p>
              ))}
            </div>
          ) : null}
        </div>

        <fieldset id="distinction-avatar" tabIndex={-1} className="scroll-mt-28">
          <legend className="text-sm font-bold text-[#183F37]">
            Avatar du Directeur Sportif
          </legend>

          <p
            id="avatarKey-help"
            className="mt-2 text-xs leading-5 text-[#60756E]"
          >
            Composez le portrait qui vous représentera auprès des autres
            managers : carnation, traits du visage, regard, coiffure et
            accessoires. Vous pourrez le modifier à tout moment.
          </p>

          <div
            className={[
              "mt-4 flex flex-col gap-5 rounded-xl border p-5 sm:flex-row sm:items-center sm:justify-between",
              avatarErrors?.length
                ? "border-[#D5B13E] bg-[#FFF9DE]"
                : "border-[#315B3E]/15 bg-[#F8FBF9]",
            ].join(" ")}
          >
            <div className="flex items-center gap-4">
              {hasSelectedAvatar ? (
                <SportingDirectorAvatar
                  avatarKey={selectedAvatarKey}
                  frameKey={selectedAvatarFrameKey}
                  size="large"
                  label="Avatar actuellement sélectionné"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#D7EEE8] text-[#278B70] shadow-md">
                  <AvatarPlaceholderIcon />
                </div>
              )}

              <div>
                <p aria-live="polite" className="font-extrabold text-[#183F37]">
                  {avatarFeedback && pending ? "Enregistrement..."
                    : avatarFeedback && state.status === "success" ? "Avatar enregistré"
                    : hasSelectedAvatar ? "Avatar sélectionné" : "Aucun avatar sélectionné"}
                </p>
                {avatarFeedback && shouldShowStateMessage && state.status === "error" ? (
                  <p role="alert" className="mt-1 text-sm font-bold text-[#9A431C]">{state.message}</p>
                ) : null}

                <p className="mt-1 max-w-md text-xs leading-5 text-[#60756E]">
                  Ce portrait apparaîtra sur votre profil public, la fiche de
                  votre équipe, dans le chat et les classements.
                </p>
                {nationalFlagCountryCode ? (
                  <p className="mt-2 text-xs font-bold leading-5 text-[#176951]">
                    Votre drapeau national est disponible dans Style → Fonds.
                  </p>
                ) : null}
              </div>
            </div>

            <button
              ref={avatarModalTriggerRef}
              data-tutorial-id="profile-avatar"
              data-tutorial-complete={hasSelectedAvatar ? "true" : "false"}
              type="button"
              disabled={pending}
              aria-haspopup="dialog"
              aria-expanded={isAvatarModalOpen}
              aria-describedby={
                avatarErrors?.length ? "avatarKey-error" : "avatarKey-help"
              }
              onClick={() => setAvatarEditor("profile")}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#278B70]/30 bg-white px-4 py-2 text-sm font-extrabold text-[#176951] transition hover:border-[#278B70] hover:bg-[#DFF4EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <AvatarChangeIcon />

              {hasSelectedAvatar ? "Modifier l’avatar" : "Créer mon avatar"}
            </button>
          </div>

          <input type="hidden" name="avatarKey" value={selectedAvatarKey} />
          {christmasWardrobe ? <input type="hidden" name="christmasCosmetics" value={JSON.stringify(selectedChristmasItems)} /> : null}
          {halloweenWardrobe ? <input type="hidden" name="halloweenCosmetics" value={JSON.stringify(selectedHalloweenItems)} /> : null}
          <input
            type="hidden"
            name="alphaTesterFrameEnabled"
            value={
              selectedAvatarFrameKey === "alpha_tester" ? "true" : "false"
            }
          />

          {avatarErrors?.length ? (
            <div id="avatarKey-error">
              {avatarErrors.map((error) => (
                <p
                  key={error}
                  className="mt-2 text-sm font-semibold text-[#80640C]"
                >
                  {error}
                </p>
              ))}
            </div>
          ) : null}
          {alphaTesterFrameErrors?.length ? (
            <div id="alphaTesterFrameEnabled-error">
              {alphaTesterFrameErrors.map((error) => (
                <p
                  key={error}
                  className="mt-2 text-sm font-semibold text-[#80640C]"
                >
                  {error}
                </p>
              ))}
            </div>
          ) : null}
        </fieldset>

        <div>
          <label
            htmlFor="countryId"
            className="block text-sm font-bold text-[#183F37]"
          >
            Nationalité
          </label>

          <div className="mt-2">
            <CountrySelect
              id="countryId"
              countries={countries}
              value={selectedCountryId}
              onChange={(countryId) => {
                setSelectedCountryId(countryId);
                dismissFieldError("countryId");
              }}
              placeholder="Sélectionnez votre nationalité"
              listAriaLabel="Liste des nationalités"
              describedBy={
                countryErrors?.length ? "countryId-error" : "countryId-help"
              }
              disabled={pending}
              invalid={Boolean(countryErrors?.length)}
              locked={isCountryLocked}
              tutorialId="profile-nationality"
              tutorialComplete={Boolean(selectedCountryId)}
            />
          </div>

          <input
            type="hidden"
            name="countryId"
            value={
              isCountryLocked && initialCountryId
                ? initialCountryId
                : selectedCountryId
            }
          />

          <p
            id="countryId-help"
            className="mt-2 text-xs leading-5 text-[#60756E]"
          >
            Cette nationalité représente uniquement votre Directeur Sportif. Le
            pays de l’équipe et de vos 7 premiers coureurs sera choisi à l’étape
            suivante. Après validation, elle ne pourra plus être modifiée.
            {!isCountryLocked && countries.some((country) => country.directorCount !== undefined) ? (
              <> Le compteur indique les DS joueurs de chaque nationalité.</>
            ) : null}
          </p>

          {countryErrors?.length ? (
            <div id="countryId-error">
              {countryErrors.map((error) => (
                <p
                  key={error}
                  className="mt-2 text-sm font-semibold text-[#80640C]"
                >
                  {error}
                </p>
              ))}
            </div>
          ) : null}
        </div>

        {!isCountryLocked ? (
          <div className="rounded-xl border border-[#D5B13E]/35 bg-[#FFF9DE] px-4 py-4">
            <p className="text-sm font-bold text-[#493B0B]">Choix définitif</p>

            <p className="mt-1 text-sm leading-6 text-[#705E23]">
              Vérifiez bien votre nationalité avant de l’enregistrer. Elle
              restera l’identité personnelle définitive de votre Directeur
              Sportif.
            </p>
          </div>
        ) : null}

        {hasAssiduTrophy ? (
          <section
            id="assidu-avatar-accessory"
            className="scroll-mt-28 rounded-xl border border-[#D7A928]/40 bg-[linear-gradient(135deg,rgba(255,242,184,0.48),rgba(221,245,240,0.55))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#80640C]">
              Distinction Assidu
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              Lunettes Premier de la classe débloquées
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              Ouvrez l’éditeur d’avatar, puis l’onglet Style, pour ajouter ou
              retirer cette paire exclusive à tout moment.
            </p>
          </section>
        ) : null}

        {sponsorAmbassadorOutfitUnlocked ? (
          <section
            id="sponsor-ambassador-avatar-outfit"
            className="scroll-mt-28 rounded-xl border border-[#D6AE3B]/40 bg-[linear-gradient(135deg,rgba(255,248,222,0.82),rgba(215,240,230,0.68))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#80640C]">
              Ambassadeur exemplaire
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              Maillot d’Or des Ambassadeurs débloqué
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              Retrouvez cette tenue vert nuit, ivoire et or dans l’onglet Style
              de l’éditeur d’avatar. Une seule saison parfaite suffit à la
              conserver pour toute votre carrière.
            </p>
          </section>
        ) : null}

        {elPresidenteOutfitUnlocked ? (
          <section
            id="el-presidente-avatar-outfit"
            className="scroll-mt-28 rounded-xl border border-[#D7A928]/45 bg-[linear-gradient(135deg,rgba(255,244,201,0.82),rgba(215,240,230,0.72))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#80640C]">
              Présidence fédérale
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              Tenue El Presidente débloquée
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              Votre prise de fonction débloque cette tenue officielle avec
              écharpe et médaille. Elle reste disponible durant toute votre
              carrière dans l’onglet Style de l’éditeur d’avatar.
            </p>
          </section>
        ) : null}

        {ambulancierOutfitUnlocked || emergencyDoctorOutfitUnlocked ? (
          <section
            id="medical-avatar-outfits"
            className="scroll-mt-28 rounded-xl border border-[#43B6A3]/40 bg-[linear-gradient(135deg,rgba(255,247,235,0.86),rgba(213,242,235,0.72))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#A52B40]">
              Sang-froid médical
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              {emergencyDoctorOutfitUnlocked
                ? "Blouse de docteur et stéthoscope débloqués"
                : "Chapeau d’infirmière débloqué"}
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              {emergencyDoctorOutfitUnlocked
                ? "La tenue complète de Médecin urgentiste vous attend dans l’onglet Style. Le chapeau d’infirmière du palier Ambulancier reste également disponible."
                : "Le chapeau d’infirmière du trophée Ambulancier vous attend dans l’onglet Style de l’éditeur d’avatar."}
            </p>
          </section>
        ) : null}

        {hasHiddenSwitchbackTrophy ? (
          <section
            id="hidden-switchback-avatar-accessory"
            className="scroll-mt-28 rounded-xl border border-[#8057B5]/35 bg-[linear-gradient(135deg,rgba(238,232,255,0.78),rgba(221,245,240,0.55))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#664293]">
              Le Virage caché
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              Lunettes d’espion débloquées
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              Ouvrez l’éditeur d’avatar, puis l’onglet Style, pour ajouter ou
              retirer cet accessoire secret à tout moment.
            </p>
          </section>
        ) : null}

        {inveteratePlayerOutfitUnlocked ? (
          <section
            id="inveterate-player-avatar-outfit"
            className="scroll-mt-28 rounded-xl border border-[#D7A928]/40 bg-[linear-gradient(135deg,rgba(255,241,184,0.72),rgba(232,224,250,0.72))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#684DA0]">
              Joueur invétéré
            </p>
            <h3 className="mt-2 text-base font-black text-[#173F37]">
              Piles de jetons débloquées
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#48665F]">
              Votre série parfaite dans La Cyclogazette débloque cette tenue
              de joueur, dont les piles de jetons couvrent le bas du buste.
              Retrouvez-la dans l’onglet Style de l’éditeur d’avatar.
            </p>
          </section>
        ) : null}

        {nightAuctionSkinUnlocked ? (
          <section
            id="night-auction-avatar-skin"
            className="scroll-mt-28 rounded-xl border border-[#7B8FD1]/40 bg-[linear-gradient(135deg,rgba(233,236,255,0.8),rgba(255,240,205,0.62))] p-4 sm:p-5"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#566AAE]">
              Skin d’avatar débloqué
            </p>
            <p className="mt-2 text-sm font-black text-[#263653]">
              Cernes — Jusqu’au bout de la nuit
            </p>
            <p className="mt-2 text-xs font-semibold leading-5 text-[#5D687D]">
              Le détail Cernes vous attend dans l’onglet Visage de l’éditeur
              d’avatar et peut se combiner avec vos lunettes et votre tenue.
            </p>
          </section>
        ) : null}

        <div className="rounded-xl border border-[#315B3E]/15 bg-[#F5F9F7] p-4 sm:p-5">
          <label className="flex cursor-pointer items-start gap-4">
            <input
              type="checkbox"
              name="hideEmail"
              value="true"
              defaultChecked={shouldHideEmailByDefault}
              disabled={pending}
              aria-invalid={Boolean(hideEmailErrors?.length)}
              aria-describedby={
                hideEmailErrors?.length ? "hideEmail-error" : "hideEmail-help"
              }
              onChange={() => dismissFieldError("hideEmail")}
              className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded border-[#315B3E]/30 accent-[#278B70] disabled:cursor-not-allowed"
            />

            <span>
              <span className="block text-sm font-bold text-[#183F37]">
                Cacher mon adresse e-mail
              </span>

              <span
                id="hideEmail-help"
                className="mt-1 block text-xs leading-5 text-[#60756E]"
              >
                Votre adresse restera utilisée pour votre connexion, mais elle
                ne sera pas affichée sur votre profil public.
              </span>
            </span>
          </label>

          {hideEmailErrors?.length ? (
            <div id="hideEmail-error">
              {hideEmailErrors.map((error) => (
                <p
                  key={error}
                  className="mt-3 text-sm font-semibold text-[#80640C]"
                >
                  {error}
                </p>
              ))}
            </div>
          ) : null}
        </div>

        <button
          data-tutorial-id="profile-save"
          data-tutorial-complete={state.status === "success" ? "true" : "false"}
          type="submit"
          disabled={
            pending ||
            !selectedAvatarKey ||
            (!isCountryLocked && !selectedCountryId)
          }
          className="min-h-12 w-full rounded-lg bg-[#F2C94C] px-5 py-3 text-sm font-extrabold uppercase tracking-[0.08em] text-[#071A17] shadow-lg transition hover:bg-[#FFD968] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#B8C5BE] disabled:text-[#60756E] disabled:shadow-none"
        >
          {pending
            ? "Enregistrement..."
            : isCountryLocked
              ? "Enregistrer les modifications"
              : "Valider mon profil"}
        </button>
      </form>

      {isAvatarModalOpen ? (
        <div
          className="fixed inset-0 z-[260] flex items-center justify-center bg-[#071A17]/70 p-0 backdrop-blur-sm sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setAvatarEditor(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="avatar-modal-title"
            aria-describedby="avatar-modal-description"
            className="h-[100dvh] w-full max-w-6xl overflow-y-auto border border-white/15 bg-[#F8FBF9] shadow-[0_30px_100px_rgba(7,26,23,0.45)] sm:h-auto sm:max-h-[92vh] sm:rounded-2xl"
          >
            <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#315B3E]/10 bg-[#F8FBF9] px-5 py-3 sm:gap-5 sm:px-7 sm:py-5">
              <div>
                <p className="hidden text-xs font-extrabold uppercase tracking-[0.16em] text-[#278B70] sm:block">
                  Directeur Sportif
                </p>

                <h2
                  id="avatar-modal-title"
                  className="text-xl font-black text-[#082A2A] sm:mt-2 sm:text-2xl"
                >
                  {hasSelectedAvatar
                    ? "Modifier votre avatar"
                    : "Créer votre avatar"}
                </h2>

                <p
                  id="avatar-modal-description"
                  className="sr-only text-sm leading-6 text-[#60756E] sm:not-sr-only sm:mt-2"
                >
                  Composez un portrait unique en ajustant chaque détail de votre
                  Directeur Sportif.
                </p>
              </div>

              <button
                ref={avatarModalCloseButtonRef}
                type="button"
                aria-label="Fermer l’éditeur d’avatar"
                onClick={() => setAvatarEditor(null)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#315B3E]/15 bg-white text-[#48665F] transition hover:border-[#278B70] hover:bg-[#DFF4EC] hover:text-[#176951] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70]"
              >
                <CloseIcon />
              </button>
            </div>

            <SportingDirectorAvatarEditor
              initialTab={avatarEditor === "shortcut" && hasSelectedAvatar ? "style" : "face"}
              saveDirectly={saveAvatarDirectly}
              ownedChristmasItems={christmasWardrobe?.owned}
              selectedChristmasItems={selectedChristmasItems}
              ownedHalloweenItems={halloweenWardrobe?.owned}
              selectedHalloweenItems={selectedHalloweenItems}
              avatarKey={selectedAvatarKey || null}
              frameKey={selectedAvatarFrameKey}
              hasAlphaTesterTrophy={hasAlphaTesterTrophy}
              hasAssiduTrophy={hasAssiduTrophy}
              hasHiddenSwitchbackTrophy={hasHiddenSwitchbackTrophy}
              onCancel={() => setAvatarEditor(null)}
              onConfirm={selectAvatar}
              patronOutfitUnlocked={patronOutfitUnlocked}
              patronHatUnlocked={patronHatUnlocked}
              sponsorAmbassadorOutfitUnlocked={
                sponsorAmbassadorOutfitUnlocked
              }
              ambulancierOutfitUnlocked={ambulancierOutfitUnlocked}
              emergencyDoctorOutfitUnlocked={emergencyDoctorOutfitUnlocked}
              inveteratePlayerOutfitUnlocked={
                inveteratePlayerOutfitUnlocked
              }
              nightAuctionSkinUnlocked={nightAuctionSkinUnlocked}
              elPresidenteOutfitUnlocked={elPresidenteOutfitUnlocked}
              galaFrameUnlocked={galaFrameUnlocked}
              galaMicrophoneUnlocked={galaMicrophoneUnlocked}
              nationalFlagCountryCode={nationalFlagCountryCode}
              unlockedCareerOutfits={unlockedCareerOutfits}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AvatarPlaceholderIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-10 w-10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21c.6-5 3.1-7.5 7.5-7.5s6.9 2.5 7.5 7.5" />
    </svg>
  );
}

function AvatarChangeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3.5 19c.5-4.1 2.3-6.2 5.5-6.2 1.2 0 2.2.3 3 .8" />
      <path d="M15 16h6" />
      <path d="M18 13v6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="m5 5 10 10" />
      <path d="m15 5-10 10" />
    </svg>
  );
}
