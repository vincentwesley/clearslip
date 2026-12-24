// The optional parts, each with its own switch in the side panel. Pure.
export interface Extras {
  /** Hide cookie notices, and answer them with "no" where the list knows how. */
  cookies: boolean;
  /** Hide YouTube's Shorts shelves and its offers for Premium. */
  clutter: boolean;
}
/** Whatever was stored -> a full set of switches. Everything here is off until the person switches it on. */
export function cleanExtras(v: unknown): Extras {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  return { cookies: o.cookies === true, clutter: o.clutter === true };
}
/** The lists of page scripts that are on. */
export const siteLists = (x: Extras): string[] => (x.cookies ? ["ublock", "cookies"] : ["ublock"]);
