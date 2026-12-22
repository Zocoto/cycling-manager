"use client";

import { useEffect, useRef, useState } from "react";
import css from "./cyclocross-guide.module.css";

const seen = new Set<string>();

// Keep a fallback for browsers that block storage. Never claim a first live
// visit from a server render, a solo practice or a background tab.
export function claimCxGuide(teamId: string) {
  if (seen.has(teamId)) return false;
  seen.add(teamId);
  const key = "cx:guide:v2:" + teamId;
  try {
    if (localStorage.getItem(key) === "1") return false;
    localStorage.setItem(key, "1");
  } catch { /* Still show the guide once in this tab. */ }
  return true;
}

const steps = [
  {
    title: "Un coureur à la fois",
    text: "Touche un dossard. Seule une consigne change la tactique de ce coureur. L’IA gère les autres en Auto. Le direct continue.",
  },
  {
    title: "Qui protège qui ?",
    text: "Sélectionne l’équipier qui va travailler, touche « Protéger », puis choisis qui il abrite dans son groupe. « Suivre » permet de prendre une roue.",
  },
  {
    title: "Choisir son effort",
    text: "« Accélérer » lance un effort individuel de 30 s maximum. « Relayer » emmène le groupe. Avec « Attaquer », ton coureur part à la fin du prochain tronçon. Un rival attaque ? Choisis « Contrer ».",
  },
  {
    title: "Garder du jus pour la ligne",
    text: "En mode simple, le sprint est automatique. Garde de l’énergie ⚡ et de la réserve d’attaque ↗ pour le final. Passe en « Manuel » pour doser l’effort de chaque coureur.",
  },
];

type Props = { teamId: string; live: boolean };

export function CxGuide({ teamId, live }: Props) {
  return <Walkthrough key={live ? teamId : "solo"} teamId={teamId} live={live} />;
}

function Walkthrough({ teamId, live }: Props) {
  const [step, setStep] = useState<number | null>(null);
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!live) return;
    function start() {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", start);
      if (claimCxGuide(teamId)) setStep(0);
    }
    const frame = requestAnimationFrame(start);
    document.addEventListener("visibilitychange", start);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", start);
    };
  }, [teamId, live]);

  const last = step === steps.length - 1;
  return <div className={css.guide} data-open={step !== null}>
    {step !== null && <div aria-live="polite" aria-atomic="true">
      <div className={css.heading}>
        <span>Guide · {step + 1}/{steps.length}</span>
        <strong>{steps[step].title}</strong>
      </div>
      <p>{!live && step === 0
        ? "Touche un dossard. Seule une consigne change la tactique de ce coureur. L’IA gère les autres en Auto. Tu peux mettre l’essai en pause."
        : steps[step].text}</p>
    </div>}
    <div className={css.buttons}>
      {step !== null && !last && <button type="button" className={css.skip}
        onClick={() => { main.current?.focus(); setStep(null); }}>Passer</button>}
      {step !== null && step > 0 && <button type="button"
        onClick={() => { if (step === 1) main.current?.focus(); setStep(step - 1); }}>Retour</button>}
      <button ref={main} type="button" className={css.next} aria-expanded={step !== null}
        onClick={() => setStep(step === null ? 0 : last ? null : step + 1)}>
        {step === null ? <>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none"
            stroke="currentColor" strokeLinejoin="round" strokeWidth="1.4">
            <path d="M8 4Q5 2 1 3v10q4-1 7 1 3-2 7-1V3Q11 2 8 4v10" />
          </svg>
          Guide
        </> : last ? "Compris" : "Suivant"}
      </button>
    </div>
  </div>;
}
