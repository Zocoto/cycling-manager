"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import {
  MAX_RIDER_GROUPS,
  RIDER_GROUP_NAME_MAX_LENGTH,
  type RiderGroup,
} from "@/lib/game/rider-groups";
import { getIntlLocale } from "@/lib/i18n/config";

type GroupDraft = Omit<RiderGroup, "id"> & { id?: string };

type Props = {
  initialGroups: RiderGroup[];
  riders: { id: string; name: string }[];
  saveAction: (draft: GroupDraft) => Promise<{ ok: true; group: RiderGroup } | { ok: false; error: string }>;
  deleteAction: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
};

const secondaryButton = "min-h-10 rounded-lg border border-[#315B3E]/20 px-3 text-sm font-bold text-[#28574C] hover:bg-[#F0F6F3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#278B70] disabled:opacity-50";
const primaryButton = "min-h-10 rounded-lg bg-[#245B4C] px-3 text-sm font-bold text-white hover:bg-[#194236] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#278B70] disabled:opacity-50";

export function RiderGroupManager({ initialGroups, riders, saveAction, deleteAction }: Props) {
  const { locale } = useLocale();
  const english = locale === "en";
  const titleId = useId();
  const nameId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const [groups, setGroups] = useState(initialGroups);
  const [draft, setDraft] = useState<GroupDraft | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const editing = draft !== null;
  const collator = new Intl.Collator(getIntlLocale(locale), { sensitivity: "base" });
  const riderIds = new Set(riders.map(({ id }) => id));
  const sortedRiders = [...riders].sort((a, b) => collator.compare(a.name, b.name));
  const sortedGroups = [...groups].sort((a, b) => collator.compare(a.name, b.name));

  function groupSizeLabel(group: RiderGroup) {
    const count = group.riderIds.filter((id) => riderIds.has(id)).length;
    return english ? `${count} ${count === 1 ? "rider" : "riders"}` : `${count} ${count > 1 ? "coureurs" : "coureur"}`;
  }

  useEffect(() => {
    if (!dialogRef.current?.open) return;
    if (confirmingDelete) {
      confirmCancelRef.current?.focus();
    } else if (editing) {
      nameRef.current?.focus();
    } else {
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [editing, confirmingDelete]);

  function showGroups() {
    setDraft(null);
    setConfirmingDelete(false);
    setError("");
  }

  function editGroup(group?: RiderGroup) {
    setNotice("");
    setError("");
    setDraft(group
      ? { ...group, riderIds: group.riderIds.filter((id) => riderIds.has(id)) }
      : { name: "", riderIds: [] });
  }

  function save() {
    if (!draft?.name.trim() || pending || confirmingDelete) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await saveAction({ ...draft, name: draft.name.trim() });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setGroups((previous) => [...previous.filter(({ id }) => id !== result.group.id), result.group]);
        showGroups();
        setNotice(english ? "Group saved." : "Groupe enregistré.");
      } catch {
        setError(english ? "Could not save the group. Try again." : "Impossible d’enregistrer le groupe. Réessayez.");
      }
    });
  }

  function remove() {
    const id = draft?.id;
    if (!id || pending) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await deleteAction(id);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setGroups((previous) => previous.filter((group) => group.id !== id));
        showGroups();
        setNotice(english ? "Group deleted." : "Groupe supprimé.");
      } catch {
        setError(english ? "Could not delete the group. Try again." : "Impossible de supprimer le groupe. Réessayez.");
      }
    });
  }

  return (
    <div data-i18n-skip className="shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-label={english ? "Manage rider groups" : "Gérer les groupes de coureurs"}
        className="min-h-8 rounded-lg border border-white/25 px-2.5 text-xs font-bold text-[#D8E6DE] hover:border-white/50 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9BDFB6]"
        onClick={() => {
          dialogRef.current?.showModal();
          titleRef.current?.focus({ preventScroll: true });
        }}
      >
        {english ? "Groups" : "Groupes"}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-busy={pending}
        onCancel={(event) => {
          if (pending || confirmingDelete || editing) {
            event.preventDefault();
            if (!pending) {
              if (confirmingDelete) {
                setConfirmingDelete(false);
                setError("");
              } else {
                showGroups();
              }
            }
          }
        }}
        onClose={() => {
          showGroups();
          setNotice("");
          triggerRef.current?.focus({ preventScroll: true });
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-[#315B3E]/20 bg-white p-4 text-[#183F37] shadow-xl backdrop:bg-[#041411]/60 sm:p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="text-lg font-black outline-none">
            {english ? "Rider groups" : "Groupes de coureurs"}
          </h2>
          <button
            type="button"
            aria-label={english ? "Close" : "Fermer"}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-xl leading-none hover:bg-[#F0F6F3] focus-visible:outline-2 focus-visible:outline-[#278B70] disabled:opacity-50"
            disabled={pending}
            onClick={() => dialogRef.current?.close()}
          >
            ×
          </button>
        </div>

        {draft ? (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <fieldset disabled={pending || confirmingDelete} className="min-w-0 space-y-3">
              <div>
                <label htmlFor={nameId} className="block text-sm font-bold">{english ? "Group name" : "Nom du groupe"}</label>
                <input
                  ref={nameRef}
                  id={nameId}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
                  required
                  maxLength={RIDER_GROUP_NAME_MAX_LENGTH}
                  className="mt-1 min-h-10 w-full rounded-lg border border-[#315B3E]/25 bg-white px-3 text-base font-semibold focus:outline-2 focus:outline-[#278B70]"
                />
              </div>
              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm font-bold">
                  {english ? "Riders" : "Coureurs"} <span className="text-[#526861]">({draft.riderIds.length})</span>
                </legend>
                <div className="max-h-[36dvh] space-y-0.5 overflow-y-auto overscroll-contain rounded-lg border border-[#315B3E]/15 p-1">
                  {sortedRiders.map(({ id, name }) => (
                    <label key={id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-semibold hover:bg-[#F0F6F3] has-checked:bg-[#EEF7F2]">
                      <input
                        type="checkbox"
                        checked={draft.riderIds.includes(id)}
                        className="size-4 shrink-0 accent-[#176951]"
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setDraft({ ...draft, riderIds: checked ? [...draft.riderIds, id] : draft.riderIds.filter((riderId) => riderId !== id) });
                        }}
                      />
                      <span className="min-w-0 break-words" translate="no">{name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </fieldset>

            {confirmingDelete ? (
              <div className="mt-4 rounded-lg border border-[#A12E2E]/25 bg-[#FFF2EF] p-3">
                <p className="text-sm font-bold text-[#842626]">{english ? "Delete this group?" : "Supprimer ce groupe ?"}</p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <button
                    ref={confirmCancelRef}
                    type="button"
                    disabled={pending}
                    className={secondaryButton}
                    onClick={() => {
                      setConfirmingDelete(false);
                      setError("");
                    }}
                  >
                    {english ? "Cancel" : "Annuler"}
                  </button>
                  <button type="button" disabled={pending} onClick={remove} className="min-h-10 rounded-lg bg-[#A12E2E] px-3 text-sm font-bold text-white hover:bg-[#842626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A12E2E] disabled:opacity-50">
                    {english ? "Delete group" : "Supprimer le groupe"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-1 min-[380px]:flex-row min-[380px]:items-center min-[380px]:gap-2">
                {draft.id ? (
                  <button type="button" disabled={pending} onClick={() => { setError(""); setConfirmingDelete(true); }} className="min-h-10 self-start rounded-md px-1 text-sm font-bold text-[#842626] hover:underline focus-visible:outline-2 focus-visible:outline-[#A12E2E] disabled:opacity-50">
                    {english ? "Delete" : "Supprimer"}
                  </button>
                ) : null}
                <div className="flex flex-1 flex-wrap justify-end gap-2">
                  <button type="button" disabled={pending} onClick={showGroups} className={secondaryButton}>
                    {english ? "Cancel" : "Annuler"}
                  </button>
                  <button type="submit" disabled={pending || !draft.name.trim()} className={primaryButton}>
                    {english ? "Save" : "Enregistrer"}
                  </button>
                </div>
              </div>
            )}
          </form>
        ) : (
          <div className="mt-3 space-y-3">
            {sortedGroups.length > 0 ? (
              <ul className="space-y-1">
                {sortedGroups.map((group) => (
                  <li key={group.id}>
                    <button type="button" onClick={() => editGroup(group)} className="flex min-h-10 w-full items-center justify-between gap-3 rounded-lg border border-[#315B3E]/15 px-3 py-2 text-left text-sm hover:bg-[#F0F6F3] focus-visible:outline-2 focus-visible:outline-[#278B70]">
                      <span className="min-w-0 break-words font-bold" translate="no">{group.name}</span>
                      <span className="shrink-0 text-xs font-semibold text-[#526861]">
                        {groupSizeLabel(group)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#526861]">
                {english ? "Create a group to quickly find its riders when entering a race." : "Créez un groupe pour retrouver ses coureurs lors d’une inscription."}
              </p>
            )}
            {groups.length < MAX_RIDER_GROUPS ? (
              <button type="button" onClick={() => editGroup()} className={secondaryButton}>
                {english ? "New group" : "Nouveau groupe"}
              </button>
            ) : (
              <p className="text-sm text-[#526861]">
                {english ? `${MAX_RIDER_GROUPS} groups maximum.` : `${MAX_RIDER_GROUPS} groupes maximum.`}
              </p>
            )}
          </div>
        )}
        {error ? <p role="alert" className="mt-3 text-sm font-bold text-[#842626]">{error}</p> : null}
        {notice ? <p role="status" className="mt-3 text-sm font-semibold text-[#176951]">{notice}</p> : null}
      </dialog>
    </div>
  );
}
