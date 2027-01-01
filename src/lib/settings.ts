// Export and import of the user's own settings (paused sites and "Hide something" rules). No chrome.* here so it is unit-testable.
// Import only ever adds: nothing already saved is changed or removed, so importing the wrong or an old file loses nothing.
import { isValidHost, withSite } from "./site";
import { addZap, cleanZaps, zapsFor, type Zaps } from "./zaps";

export const SETTINGS_KIND = "clearslip-settings";
export const SETTINGS_VERSION = 1;
/** Far above the largest file Clearslip can write (1,000 sites, 500 hosts x 100 rules), so a wrong file is refused before it is parsed. */
export const MAX_SETTINGS_TEXT = 40_000_000;

export interface Settings {
  off: string[];
  zaps: Zaps;
}

export const cleanOff = (off: unknown): string[] => (Array.isArray(off) ? off.filter(isValidHost) : []);
const countRules = (z: Zaps): number => Object.values(z).reduce((n, s) => n + s.length, 0);

export function exportText(s: Settings): string {
  return JSON.stringify({ kind: SETTINGS_KIND, version: SETTINGS_VERSION, pausedSites: s.off, hiddenItems: s.zaps }, null, 2);
}

export type ReadResult = { ok: true; settings: Settings } | { ok: false; reason: "not-settings" | "newer" };

/** Reads an exported file. The file is untrusted: only valid host names and safe selectors come through. */
export function readSettings(text: unknown): ReadResult {
  if (typeof text !== "string" || text.length > MAX_SETTINGS_TEXT) return { ok: false, reason: "not-settings" };
  let v: { kind?: unknown; version?: unknown; pausedSites?: unknown; hiddenItems?: unknown } | null;
  try {
    v = JSON.parse(text.replace(/^\uFEFF/, "")) as typeof v;
  } catch {
    return { ok: false, reason: "not-settings" };
  }
  if (typeof v !== "object" || v === null || v.kind !== SETTINGS_KIND || typeof v.version !== "number") return { ok: false, reason: "not-settings" };
  if (v.version > SETTINGS_VERSION) return { ok: false, reason: "newer" };
  return { ok: true, settings: { off: cleanOff(v.pausedSites), zaps: cleanZaps(v.hiddenItems) } };
}

export interface MergeResult extends Settings {
  /** What this import added, and what did not fit under Clearslip's own limits. */
  addedSites: number;
  addedRules: number;
  skipped: number;
}

/** `incoming` added to `current`; both kept. */
export function mergeSettings(current: Settings, incoming: Settings): MergeResult {
  let { off, zaps } = current;
  let addedSites = 0;
  let skipped = 0;
  for (const host of incoming.off) {
    if (off.includes(host)) continue;
    const r = withSite(off, host, true);
    if (r.limit) skipped++;
    else {
      off = r.off;
      addedSites++;
    }
  }
  const before = countRules(zaps);
  for (const host of Object.keys(incoming.zaps)) {
    for (const sel of zapsFor(incoming.zaps, host)) {
      const r = addZap(zaps, host, sel);
      if (r.ok) zaps = r.zaps;
      else skipped++;
    }
  }
  return { off, zaps, addedSites, addedRules: countRules(zaps) - before, skipped };
}
