"use client";

import { useState } from "react";

import { getSeasonFiveGalaReplayEmbedUrl } from "@/lib/game/season-five-gala-replay";

import styles from "./season-five-gala-results.module.css";

export function SeasonFiveGalaReplay() {
  const [player, setPlayer] = useState<{ url: string | null } | null>(null);

  return (
    <div className={styles.playerRegion}>
      {player?.url ? (
        <iframe
          className={styles.player}
          title="Replay du Gala des Lumières commenté par Gouille"
          src={player.url}
          sandbox="allow-scripts allow-same-origin allow-presentation"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : player ? (
        <p className={styles.playerNotice} role="status">Le replay est accessible via le lien Twitch ci-dessus.</p>
      ) : (
        <button
          type="button"
          className={styles.playerPrompt}
          onClick={() => setPlayer({ url: getSeasonFiveGalaReplayEmbedUrl(window.location.hostname) })}
        >
          <span className={styles.playIcon} aria-hidden="true">▶</span>
          <strong>Afficher le lecteur Twitch</strong>
          <span>Le lecteur externe se charge à votre demande.</span>
        </button>
      )}
      <p className={styles.playerMobile}>Ouvrez le replay sur Twitch pour le regarder sur petit écran.</p>
    </div>
  );
}
