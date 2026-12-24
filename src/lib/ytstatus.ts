// How YouTube is doing in the current tab, for the popup. The popup asks the page itself when it opens
// (scripting.executeScript in the page's own world), so nothing of Clearslip's has to sit in the page waiting to be read.

export interface YoutubeReading {
  premium: boolean;
  /** The player's own status ("OK", "UNPLAYABLE", ...), null when there is no video on the page. */
  status: string | null;
  /** YouTube refused the video in a way that names an ad blocker. */
  refused: boolean;
  /** An ad is on screen right now. */
  ad: boolean;
  /** Meant to be playing, but nothing has arrived to play. */
  waiting: boolean;
}

/** Runs inside the YouTube page: must stay self-contained (no imports, no outer names) and must only read. */
export function readYoutube(): YoutubeReading {
  const text = (v: unknown): string => {
    try {
      return JSON.stringify(v) ?? "";
    } catch {
      return "";
    }
  };
  type Status = { status?: unknown; reason?: unknown; errorScreen?: unknown };
  type Response = { playabilityStatus?: Status } | null | undefined;
  type Bar = { logo?: { topbarLogoRenderer?: { iconImage?: { iconType?: unknown } } } };
  const w = window as unknown as Record<string, { topbar?: Record<string, Bar>; playabilityStatus?: Status } | undefined>;
  const el = document.querySelector(location.pathname.startsWith("/shorts/") ? "#shorts-player" : "#movie_player") as
    | (Element & { getPlayerResponse?: () => Response })
    | null;
  let r: Response;
  try {
    r = el?.getPlayerResponse?.();
  } catch {
    r = undefined;
  }
  r ??= w["ytInitialPlayerResponse"];
  const ps = r?.playabilityStatus;
  const status = typeof ps?.status === "string" ? ps.status : null;
  const bad = status !== null && status !== "OK";
  const why = bad ? text(ps) : "";
  return {
    premium: Object.values(w["ytInitialData"]?.topbar ?? {}).some((b) => b?.logo?.topbarLogoRenderer?.iconImage?.iconType === "YOUTUBE_PREMIUM_LOGO"),
    status,
    // Clearslip removes the "ad blockers are not allowed" screen itself, so an error with no reason and no screen left is that wall.
    refused: why.includes("support.google.com/youtube/answer/3037019") || why.includes("nforcementMessageViewModel") || (bad && !ps?.reason && !ps?.errorScreen),
    waiting: ((v) => !!v && !v.paused && !v.ended && v.readyState < 3)(el?.querySelector?.("video")),
    ad: el !== null && (el.classList.contains("ad-showing") || el.classList.contains("ad-interrupting")),
  };
}

export type YoutubeState = "premium" | "refused" | "ad" | "slow" | "ok" | "unplayable" | "no-video";

/** `waited`: how many looks in a row, a second apart, found the video waiting. */
export const SLOW_AFTER = 4;
export function youtubeState(r: YoutubeReading, waited = 0): YoutubeState {
  if (r.premium) return "premium";
  if (r.refused) return "refused";
  if (r.ad) return "ad";
  if (r.status === null) return "no-video";
  if (r.status !== "OK") return "unplayable";
  return waited >= SLOW_AFTER ? "slow" : "ok";
}

export const YOUTUBE_TEXT: Record<YoutubeState, string> = {
  premium: "YouTube Premium: no ads to block, so Clearslip leaves YouTube alone.",
  refused: "YouTube refused this video because of ad blocking.",
  ad: "YouTube: an ad got through. Clearslip mutes and covers it, and skips it if it can. If this keeps happening, press Report a problem below.",
  slow: "YouTube is holding this video back. It usually starts within 25 seconds. If this keeps happening, try the other script: Full receipt, then YouTube.",
  ok: "YouTube: this video is playing without ads.",
  unplayable: "YouTube isn't playing this video. If others play, it is only this one (private, or it needs a sign-in).",
  "no-video": "YouTube: open a video to see how it is doing.",
};
