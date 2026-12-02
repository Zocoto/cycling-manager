"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { getRosterArbitrationTitle } from "@/lib/game/roster-arbitration";

type RiderOption = { id: string; name: string; age: number; general: number };

const secondaryButton = "min-h-11 rounded-xl border border-[#315B3E]/25 bg-white px-4 py-2 text-sm font-bold text-[#183F37] hover:bg-[#F2F6F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176951] disabled:opacity-60";
const releaseButton = "min-h-11 rounded-xl bg-[#A12E2E] px-4 py-2 text-sm font-bold text-white hover:bg-[#842626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A12E2E] disabled:cursor-not-allowed disabled:opacity-60";

export function RosterOverflowArbitration({ countToRelease, riderOptions, action }: {
  countToRelease: number;
  riderOptions: RiderOption[];
  action: (data: FormData) => Promise<void>;
}) {
  const titleId = useId();
  const dialogTitleId = useId();
  const consequencesId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleRef = useRef<HTMLHeadingElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const selectedRiders = riderOptions.filter((rider) => selectedIds.includes(rider.id));
  const singleRider = countToRelease === 1;
  const canChoose = riderOptions.length >= countToRelease;
  const selectionComplete = selectedRiders.length === countToRelease;

  const [, submitRelease, pending] = useActionState(async (_previous: null, data: FormData) => {
    await action(data);
    setSelectedIds([]);
    dialogRef.current?.close();
    return null;
  }, null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    dialog.scrollTop = 0;
    const focusTarget = confirming ? backButtonRef.current : dialogTitleRef.current;
    focusTarget?.focus({ preventScroll: true });
  }, [confirming]);

  function chooseRider(id: string, checked: boolean) {
    const currentIds = selectedRiders.map((rider) => rider.id);
    if (!checked) {
      setSelectedIds(currentIds.filter((selectedId) => selectedId !== id));
    } else if (singleRider) {
      setSelectedIds([id]);
    } else if (currentIds.length < countToRelease) {
      setSelectedIds([...currentIds, id]);
    }
  }

  if (countToRelease < 1) return null;

  return (
    <section id="arbitrage-effectif" aria-labelledby={titleId} data-site-theme-preserve
      className="mt-5 scroll-mt-24 rounded-2xl border border-[#C99B36]/50 bg-[#FFF8DC] p-4 text-[#183F37] shadow-sm sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id={titleId} className="text-lg font-black text-[#78591D]">
            {getRosterArbitrationTitle(countToRelease)}
          </h2>
          <p className="mt-1 text-sm font-semibold">
            {canChoose ? "Votre effectif dépasse la limite autorisée." : "Il n’y a pas assez de coureurs disponibles pour terminer l’arbitrage."}
          </p>
        </div>
        {canChoose ? (
          <button type="button" ref={openButtonRef} aria-haspopup="dialog" className={secondaryButton}
            onClick={() => {
              dialogRef.current?.showModal();
              dialogTitleRef.current?.focus({ preventScroll: true });
            }}>
            {singleRider ? "Choisir le coureur" : "Choisir les coureurs"}
          </button>
        ) : null}
      </div>

      {canChoose ? (
        <dialog ref={dialogRef} aria-labelledby={dialogTitleId} aria-describedby={confirming ? consequencesId : undefined}
          onCancel={(event) => {
            event.preventDefault();
            if (pending) return;
            if (confirming) setConfirming(false);
            else dialogRef.current?.close();
          }}
          onClose={() => {
            setConfirming(false);
            openButtonRef.current?.focus({ preventScroll: true });
          }}
          className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-[#315B3E]/20 bg-[#FFFDF4] p-4 text-[#183F37] shadow-xl backdrop:bg-[#041411]/65 sm:p-6">
          <h2 id={dialogTitleId} ref={dialogTitleRef} tabIndex={-1} className="text-xl font-black outline-none">
            {confirming
              ? singleRider ? "Confirmer le départ" : "Confirmer les départs"
              : singleRider ? "Choisissez le coureur à libérer" : "Choisissez les coureurs à libérer"}
          </h2>

          {confirming ? (
            <form action={submitRelease} aria-busy={pending}
              onSubmit={(event) => { if (!selectionComplete || pending) event.preventDefault(); }}>
              <input type="hidden" name="confirmation" value="release" />
              <ul className="mt-3 max-h-[40dvh] space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-[#315B3E]/15 bg-white p-3">
                {selectedRiders.map((rider) => (
                  <li key={rider.id} className="break-words font-bold">
                    <span translate="no">{rider.name}</span>
                    <input type="hidden" name="riderId" value={rider.id} />
                  </li>
                ))}
              </ul>
              <p id={consequencesId} className="mt-3 text-sm font-semibold leading-6 text-[#842626]">
                {singleRider
                  ? "Le départ est définitif. Le coureur devient agent libre. Aucune indemnité de rupture ne sera due."
                  : "Les départs sont définitifs. Les coureurs deviennent agents libres. Aucune indemnité de rupture ne sera due."}
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button type="button" ref={backButtonRef} disabled={pending} className={secondaryButton}
                  onClick={() => setConfirming(false)}>
                  Modifier la sélection
                </button>
                <button type="submit" disabled={!selectionComplete || pending} className={releaseButton}>
                  {pending ? "Libération en cours…" : singleRider ? "Libérer ce coureur" : "Libérer ces coureurs"}
                </button>
              </div>
            </form>
          ) : (
            <>
              <p role="status" className="mt-1 text-sm font-bold text-[#78591D]">
                {`${selectedRiders.length} / ${countToRelease} sélectionnés`}
              </p>
              <div role="group" aria-labelledby={dialogTitleId} className="my-3 max-h-[48dvh] space-y-1 overflow-y-auto overscroll-contain p-1">
                {riderOptions.map((rider) => {
                  const checked = selectedIds.includes(rider.id);
                  const disabled = !singleRider && selectedRiders.length >= countToRelease && !checked;
                  return (
                    <label key={rider.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[#315B3E]/15 bg-white px-3 py-2 has-checked:border-[#176951]/55 has-checked:bg-[#EEF7F2] has-disabled:cursor-default has-disabled:opacity-60">
                      <input type={singleRider ? "radio" : "checkbox"} name={singleRider ? dialogTitleId : undefined}
                        checked={checked} disabled={disabled} onChange={(event) => chooseRider(rider.id, event.currentTarget.checked)}
                        className="size-4 shrink-0 accent-[#176951]" />
                      <span className="min-w-0 flex-1">
                        <span translate="no" className="block break-words text-sm font-bold">{rider.name}</span>
                        <span className="block text-xs text-[#526861]">{`${rider.age} ans`}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-[#526861]">
                        <span className="block">Moyenne</span>
                        <span className="block text-sm font-black tabular-nums text-[#183F37]">{rider.general}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className={secondaryButton} onClick={() => dialogRef.current?.close()}>Annuler</button>
                <button type="button" disabled={!selectionComplete} className={releaseButton} onClick={() => setConfirming(true)}>Continuer</button>
              </div>
            </>
          )}
        </dialog>
      ) : null}
    </section>
  );
}
