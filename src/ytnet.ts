// The safety net on YouTube: when an ad plays even though its schedule was removed, mute it, cover the picture and get
// past it, by jumping to its end or pressing YouTube's own Skip button. Runs in the page's own world, because only the
// player knows how long the video is and where a stitched ad ends. While no ad is on screen it only looks.
import { decide, newMemory } from "./lib/safetynet";
import { isPremium } from "./lib/ytads";

type Player = HTMLElement & {
  getPlayerResponse?: () => { videoDetails?: { lengthSeconds?: string; isLive?: boolean } } | undefined;
  getStatsForNerds?: () => { debug_info?: string } | undefined;
  getProgressState?: () => { duration?: number } | undefined;
  seekTo?: (s: number) => void;
};
const SKIP = ".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button, .ytm-skip-ad-button, [class*='skip-ad'] > button";
const memory = newMemory();
let held: { video: HTMLVideoElement; unmute: boolean; cover: HTMLElement; text: HTMLElement } | null = null;
let quietUntil = 0;
let tick = 0;

// YouTube saves the volume when it changes. Our mute is for the length of an ad, so YouTube doesn't hear of it: otherwise
// closing the tab during an ad would leave the next video silent.
addEventListener("volumechange", (e) => {
  if (performance.now() < quietUntil && e.target === held?.video) e.stopImmediatePropagation();
}, true);
function setMuted(video: HTMLVideoElement, on: boolean): void {
  quietUntil = performance.now() + 300;
  video.muted = on;
}

/** Above the picture and below YouTube's own buttons, so Skip and the volume stay within reach. Closed to the page. */
function coverOf(player: HTMLElement): { cover: HTMLElement; text: HTMLElement } {
  const cover = document.createElement("div");
  const text = document.createElement("p");
  for (const [k, v] of [["position", "absolute"], ["inset", "0"], ["z-index", "11"], ["display", "grid"], ["place-items", "center"], ["background", "#11150e"]]) cover.style.setProperty(k, v, "important");
  for (const [k, v] of [["margin", "0"], ["padding", "0 24px"], ["font", "500 18px/1.4 system-ui, sans-serif"], ["color", "#e8efe4"], ["text-align", "center"]]) text.style.setProperty(k, v);
  text.setAttribute("role", "status");
  cover.attachShadow({ mode: "closed" }).append(text);
  player.append(cover);
  return { cover, text };
}
function release(): void {
  if (!held) return;
  const { video, unmute, cover } = held;
  if (unmute && video.muted) setMuted(video, false);
  cover.remove();
  setTimeout(() => (held = null)); // the volume change arrives a moment later and still has to be recognised
}

function look(): void {
  const player = document.querySelector<Player>("#movie_player, #shorts-player, .html5-video-player");
  const video = player?.querySelector("video");
  if (!player || !video) return release();
  const ad = player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting");
  // The statistics cost a little, so without an ad mark they are read once a second.
  const stitched = (ad || tick++ % 4 === 0 || held !== null) && !!player.getStatsForNerds?.()?.debug_info?.startsWith("SSAP, AD");
  if ((ad || stitched) && isPremium((window as { ytInitialData?: unknown }).ytInitialData)) return;
  const details = player.getPlayerResponse?.()?.videoDetails;
  const act = decide(
    {
      now: performance.now(),
      ad,
      stitched,
      src: video.currentSrc || video.src,
      duration: video.duration,
      length: details?.isLive ? 0 : Number(details?.lengthSeconds || NaN),
      adEnd: stitched ? (player.getProgressState?.()?.duration ?? 0) : 0,
    },
    memory,
  );
  if (!act.hold) return release();
  if (held?.video !== video || !held.cover.isConnected) {
    held?.cover.remove();
    held = { video, unmute: held?.video === video ? held.unmute : !video.muted, ...coverOf(player) };
    setMuted(video, true);
  }
  const say = act.stuck ? "An ad is playing without sound. Press YouTube's Skip button when it shows." : "Skipping an ad";
  if (held.text.textContent !== say) held.text.textContent = say;
  if (act.jump === "file") video.currentTime = video.duration;
  else if (act.jump === "stitched") player.seekTo?.(player.getProgressState?.()?.duration ?? 0);
  player.querySelector<HTMLElement>(SKIP)?.click();
}

setInterval(() => {
  try {
    look();
  } catch {
    /* fail open: the ad plays */
  }
}, 250);
