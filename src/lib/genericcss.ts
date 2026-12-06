// Registration of the generic cosmetic sheet as a content script (applied at document_start, no message round trip).
// Pure: no chrome.* so it is unit-testable. Per-site data (pauses, list exceptions) becomes excludeMatches.
import type { Specific } from "../compiler/cosmetic.ts";
import { isValidHost } from "./site";

export const GENERIC_SCRIPT_ID = "generic-css";
export const GENERIC_CSS_FILE = "rulesets/cosmetic-generic.css";

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Match patterns for a host and its subdomains. IPv4 literals have no subdomains (`*.` is not valid in front of one). */
export const hostPatterns = (host: string): string[] => (IPV4.test(host) ? [`*://${host}/*`] : [`*://${host}/*`, `*://*.${host}/*`]);

/**
 * Hosts where the registered sheet must NOT apply: paused sites, sites whose list says elemhide or generichide,
 * and hosts with generic exceptions (those keep the per-frame generic-minus-exceptions path in the worker).
 */
export function genericExcluded(off: readonly string[], data: Pick<Specific, "noCosmetic" | "noGeneric" | "genericOff">): string[] {
  const all = [...off, ...(data.noCosmetic ?? []), ...(data.noGeneric ?? []), ...Object.keys(data.genericOff ?? {})];
  return [...new Set(all.filter(isValidHost))].sort();
}

export function genericCssScript(excluded: readonly string[]) {
  return {
    id: GENERIC_SCRIPT_ID,
    css: [GENERIC_CSS_FILE],
    matches: ["<all_urls>"],
    excludeMatches: [...new Set(excluded.flatMap(hostPatterns))],
    allFrames: true,
    matchOriginAsFallback: true,
    runAt: "document_start" as const,
    persistAcrossSessions: true,
  };
}
