// Pure helpers for keeping YouTube videos playing (personal build). No chrome.* or DOM here so they are unit-testable.
//
// Since late 2026 YouTube can answer a player request with "Something went wrong. Please try again later." and a
// "Learn more" link (error 282054944 in the player) when it decides the viewer blocks ads: the player response's
// playability status is UNPLAYABLE and its error screen links to YouTube's help answer 3037019. Removing the ad
// schedule from the response (what `ytads.ts` does) is one of the things that can trigger it.
//
// The way out used by maintained filter lists is to ask YouTube for a playback context that carries no ads in the
// first place, so nothing has to be removed: the player request names a different client screen or player params.
// The values below are YouTube API values observed in public filter lists (read 2026-12-11); the code is Clearslip's
// own (MIT), written from scratch. YouTube changes this often: when a variant stops working, add or reorder here.

/** One way of asking YouTube for a playback without ads. Applied to the JSON body of a /youtubei/v1/player request. */
export interface Variant {
  readonly name: string;
  /** Changes a player request in place. Returns false when this variant does not fit the request (left unchanged). */
  apply(req: PlayerRequest): boolean;
}

export interface PlayerRequest {
  videoId: string;
  context: { client: { clientName?: unknown; clientScreen?: unknown; [k: string]: unknown }; [k: string]: unknown };
  params?: unknown;
  [k: string]: unknown;
}

const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const dig = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((x, k) => (obj(x) ? x[k] : undefined), v);

/** Desktop watch page and the embedded player. Mobile web (MWEB), Music (WEB_REMIX) and TV are left alone. */
const CLIENTS = new Set(["WEB", "WEB_EMBEDDED_PLAYER"]);

/** A /youtubei/v1/player request body from the desktop or embedded player (what the variants may change). */
export function isPlayerRequest(v: unknown): v is PlayerRequest {
  return (
    obj(v) &&
    typeof v.videoId === "string" &&
    obj(dig(v, "playbackContext", "contentPlaybackContext")) &&
    CLIENTS.has(dig(v, "context", "client", "clientName") as string)
  );
}

/** Shorts and playlists carry their own `params`; a variant that sets `params` must not overwrite them. */
const freeParams = (r: PlayerRequest): boolean => r.params === undefined || r.params === "";

export const VARIANTS: readonly Variant[] = [
  {
    // The client says the video plays on a channel page (where YouTube shows the channel trailer without ads).
    name: "channel-screen",
    apply(r) {
      r.context.client.clientScreen = "CHANNEL";
      return true;
    },
  },
  {
    name: "params-a",
    apply(r) {
      if (!freeParams(r)) return false;
      r.params = "eAFgAQ";
      return true;
    },
  },
  {
    name: "params-b",
    apply(r) {
      if (!freeParams(r) || r.context.client.clientName !== "WEB") return false;
      r.params = "oAEBogYBLg";
      return true;
    },
  },
];

/** YouTube's help answer that its "Something went wrong" refusal links to ("Learn more"). */
const REFUSAL_LINK = "support.google.com/youtube/answer/3037019";

export type Playability = "ok" | "refused" | "enforcement" | "other";

/**
 * For a player response (or an object holding one under `playerResponse`): "ok" when it plays, "refused" for the
 * "Something went wrong" refusal described above, "enforcement" for the older "Ad blockers are not allowed" wall,
 * "other" for any other non-playable status (age gate, private video, captcha, ...). Undefined for anything that is
 * not a player response. Call it before pruning, which deletes the enforcement message.
 */
export function playability(v: unknown): Playability | undefined {
  const ps = dig(v, "playabilityStatus") ?? dig(v, "playerResponse", "playabilityStatus");
  const status = dig(ps, "status");
  if (typeof status !== "string") return undefined;
  if (status === "OK") return "ok";
  let text: string;
  try {
    text = JSON.stringify(ps); // error responses are small: no streaming data
  } catch {
    return "other";
  }
  if (text.includes("nforcementMessageViewModel\"")) return "enforcement";
  // A captcha ("confirm you're not a bot") is YouTube asking the person, not an ad-block refusal: leave it alone.
  if (text.includes("CaptchaViewModel") || text.includes("captcha")) return "other";
  return text.includes(REFUSAL_LINK) ? "refused" : "other";
}

/** The video id of a player response, if it names one. */
export function videoIdOf(v: unknown): string | undefined {
  const id = dig(v, "videoDetails", "videoId") ?? dig(v, "playerResponse", "videoDetails", "videoId");
  return typeof id === "string" && id ? id : undefined;
}

/**
 * Which variant the next player request uses. Starts with none (YouTube's own request, ads removed from the answer
 * as before). Each refusal moves on to the next variant and asks for a reload of that video; a variant that played
 * is kept for the rest of the tab's life. When every variant was refused for one video, it gives up for that video
 * (the popup then offers "Pause on YouTube").
 */
export class PlaybackFix {
  private index = -1; // -1: no variant
  private readonly tries = new Map<string, number>();
  private readonly variants: readonly Variant[];
  constructor(variants: readonly Variant[] = VARIANTS) {
    this.variants = variants;
  }

  get current(): Variant | undefined {
    return this.index >= 0 ? this.variants[this.index] : undefined;
  }

  /** Applies the current variant to a player request in place. Returns the variant's name when it changed something. */
  edit(req: unknown): string | undefined {
    const v = this.current;
    if (!v || !isPlayerRequest(req)) return undefined;
    return v.apply(req) ? v.name : undefined;
  }

  /**
   * A refusal arrived for this video. Returns true when another variant is now active and the video should be
   * reloaded, false when every variant has been tried for it (give up).
   */
  refused(videoId: string): boolean {
    const n = (this.tries.get(videoId) ?? 0) + 1;
    this.tries.set(videoId, n);
    if (n > this.variants.length) return false;
    this.index = (this.index + 1) % this.variants.length;
    return true;
  }

  /** The video played: keep the current variant, forget the count for that video. */
  played(videoId: string): void {
    this.tries.delete(videoId);
  }
}
