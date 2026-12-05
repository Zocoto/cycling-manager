const videoId = "2949053042";

export const GALA_S5_REPLAY_URL = `https://www.twitch.tv/videos/${videoId}`;

export function getSeasonFiveGalaReplayEmbedUrl(hostname: string): string | null {
  if (hostname !== "cyclostratege.fr" && hostname !== "www.cyclostratege.fr") return null;

  const query = new URLSearchParams({ video: `v${videoId}`, parent: hostname, autoplay: "false" });
  return `https://player.twitch.tv/?${query}`;
}
