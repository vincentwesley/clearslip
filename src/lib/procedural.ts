// Pure matcher and per-frame selection for procedural cosmetic rules. No chrome.* and no DOM globals, so it is unit-testable.
import type { PNode, POp, PRule, Procedural } from "../compiler/procedural.ts";
import { hostSuffixes, siteIsOff } from "./site";

export const MAX_CANDIDATES = 5000; // per rule per pass; more than this and the rule is skipped for that pass
const TEXT_CAP = 20000; // characters of an element's text that are examined

export interface Root {
  querySelectorAll(selectors: string): ArrayLike<El>;
}
export interface El extends Root {
  textContent: string | null;
  matches(selectors: string): boolean;
}

/** Rules for one frame: host suffixes of `frame`, minus rules switched off there. Empty when the site is paused or has noCosmetic. */
export function planProcedural(site: string, frame: string, data: Procedural, noCosmetic: readonly string[]): PRule[] {
  if (siteIsOff(noCosmetic, site)) return [];
  const walk = hostSuffixes(frame);
  const off = new Set(walk.flatMap((h) => (Object.hasOwn(data.unhide, h) ? data.unhide[h] : [])));
  const seen = new Set<string>();
  return walk
    .flatMap((h) => (Object.hasOwn(data.hide, h) ? data.hide[h] : []))
    .filter((r) => !off.has(r.k) && !seen.has(r.k) && seen.add(r.k));
}

const regexes = new Map<string, RegExp | null>();
function regex(src: string, flags: string): RegExp | null {
  const key = `${flags}/${src}`;
  if (!regexes.has(key)) {
    try {
      regexes.set(key, new RegExp(src, flags));
    } catch {
      regexes.set(key, null);
    }
  }
  return regexes.get(key) ?? null;
}

function test(e: El, op: POp): boolean {
  if (op[0] === "h") {
    const inner = op[1];
    if (inner.o.length) return evaluate(e, inner).length > 0;
    try {
      return e.matches(`:has(${inner.c})`);
    } catch {
      return false;
    }
  }
  const text = (e.textContent ?? "").slice(0, TEXT_CAP);
  if (op[0] === "t") return text.includes(op[1]);
  return regex(op[1], op[2])?.test(text) ?? false;
}

/** Elements under `root` matching the CSS prefix and then every step in order. */
export function evaluate(root: Root, node: PNode): El[] {
  let list: El[];
  try {
    const found = root.querySelectorAll(node.c);
    if (found.length > MAX_CANDIDATES) return [];
    list = Array.from(found);
  } catch {
    return [];
  }
  for (const op of node.o) list = list.filter((e) => test(e, op));
  return list;
}
