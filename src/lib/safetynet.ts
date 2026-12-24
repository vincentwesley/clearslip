// What to do about an ad that plays anyway (src/ytnet.ts). Pure, so an hour of normal playback can be tested in a moment.

/** What the player looks like right now. */
export interface Reading {
  now: number;
  /** YouTube's own mark on its player for "an ad is on screen". */
  ad: boolean;
  /** The part of a stitched stream that is playing is an ad, by the player's own statistics. */
  stitched: boolean;
  /** Address of what the video element plays; "" for none. */
  src: string;
  /** Length of what the video element plays, in seconds (NaN or Infinity when unknown or live). */
  duration: number;
  /** Length of the video the person opened, in seconds; 0 when live, NaN when unknown. */
  length: number;
  /** Where the stitched ad ends, by the player's own progress. */
  adEnd: number;
}
export interface Memory {
  since: number | null;
  /** The address that last played for a second without an ad: the person's own video, never jumped to its end. */
  own: string;
  /** The address playing without an ad now, and since when. */
  plain: { src: string; at: number };
  jumps: Map<string, { n: number; at: number }>;
}
export interface Action {
  /** Mute, cover the picture and press YouTube's Skip button while this is true. */
  hold: boolean;
  /** Jump to the end of the ad: of the video element's file, or of the ad's part of a stitched stream. */
  jump: "none" | "file" | "stitched";
  /** Clearslip has tried and the ad is still there. */
  stuck: boolean;
}

export const newMemory = (): Memory => ({ since: null, own: "", plain: { src: "", at: 0 }, jumps: new Map() });

const LONGEST_AD = 600;
const MAX_JUMPS = 5;
const JUMP_GAP_MS = 500;
const STUCK_MS = 4000;

export function decide(r: Reading, m: Memory): Action {
  if (!r.ad && !r.stitched) {
    m.since = null;
    // The ad's file can be there a moment before its mark is.
    if (r.src !== m.plain.src) m.plain = { src: r.src, at: r.now };
    else if (r.src && r.now - m.plain.at >= 1000) m.own = r.src;
    return { hold: false, jump: "none", stuck: false };
  }
  m.since ??= r.now;
  m.plain = { src: "", at: 0 };
  // Only a file of its own, of an ad's length, and not the length of the video itself: jumping to the end of the
  // person's own video would be worse than any ad.
  const file = r.src !== "" && r.src !== m.own && r.duration > 0 && r.duration <= LONGEST_AD && !Number.isNaN(r.length) && Math.abs(r.duration - r.length) > 2;
  let jump: Action["jump"] = r.stitched && r.adEnd > 0 && Number.isFinite(r.adEnd) ? "stitched" : !r.stitched && file ? "file" : "none";
  if (jump !== "none") {
    const key = jump === "file" ? r.src : `${r.src} ${r.adEnd}`;
    const t = m.jumps.get(key) ?? { n: 0, at: -Infinity };
    if (t.n >= MAX_JUMPS || r.now - t.at < JUMP_GAP_MS) jump = "none";
    else m.jumps.set(key, { n: t.n + 1, at: r.now });
    if (m.jumps.size > 100) m.jumps.clear();
  }
  return { hold: true, jump, stuck: r.now - m.since >= STUCK_MS };
}
