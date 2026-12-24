import { COOKIE_RULESET, DETAIL_IDS } from "../compiler/types.ts";

export type Mode = "detail" | "compact";

/**
 * Detail rulesets when they fit. `free` is what Chrome reports after our enabled rulesets already took
 * their share, so every enabled ruleset of ours is credited back: the answer is the same whatever is
 * enabled at startup (no flip-flopping under a tight quota).
 */
export function pickMode(counts: Record<string, number>, enabled: readonly string[], free: number): Mode {
  const need = DETAIL_IDS.reduce((s, id) => s + (counts[id] ?? 0), 0);
  // `transforms` stays enabled in both modes, and `cookies` has its own switch, so they are not credited back.
  const room = free + enabled.reduce((s, id) => s + (id === "transforms" || id === COOKIE_RULESET ? 0 : (counts[id] ?? 0)), 0);
  return need > 0 && room >= need ? "detail" : "compact";
}
