// Pure matcher and per-frame selection for procedural cosmetic rules. No chrome.* and no DOM globals beyond what `env` hands in,
// so it is unit-testable.
import type { PMatch, PNode, POp, PRule, Procedural } from "../compiler/procedural.ts";
import { hostSuffixes, siteIsOff } from "./site";

export const MAX_CANDIDATES = 5000; // per rule per pass; more than this and the rule is skipped for that pass
const TEXT_CAP = 20000; // characters of an element's text that are examined

export interface Root {
  querySelectorAll(selectors: string): ArrayLike<El>;
}
export interface El extends Root {
  textContent: string | null;
  matches(selectors: string): boolean;
  parentElement?: El | null;
  children?: ArrayLike<El>;
  closest?(selectors: string): El | null;
  contains?(other: El): boolean;
  getAttributeNames?(): string[];
  getAttribute?(name: string): string | null;
}
/** What a step needs from the page besides the element itself. */
export interface Env {
  style(e: El, pseudo: string, prop: string): string;
  xpath(e: El, expr: string): El[];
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
/** A regex anywhere in `s`; plain text must be all of `s`, or part of it with `part`. */
export const matches = (m: PMatch, s: string, part = false): boolean =>
  typeof m === "string" ? (part ? s.includes(m) : s === m) : (regex(m[0], m[1])?.test(s) ?? false);

const attempt = <T>(f: () => T, none: T): T => {
  try {
    return f();
  } catch {
    return none; // a selector or expression the browser rejects
  }
};

function test(e: El, op: POp, env?: Env): boolean {
  switch (op[0]) {
    case "h": {
      const inner = op[1];
      return inner.o.length ? evaluate(e, inner, env).length > 0 : attempt(() => e.matches(`:has(${inner.c})`), false);
    }
    case "n":
      return !(attempt(() => e.matches(op[1].c), false) && steps([e], op[1].o, env).length);
    case "c":
      return !!env && matches(op[3], env.style(e, op[1], op[2]));
    case "a":
      return (e.getAttributeNames?.() ?? []).some((n) => matches(op[1], n) && (op[2] === null || matches(op[2], e.getAttribute?.(n) ?? "")));
    case "l":
      return (e.textContent ?? "").length >= op[1];
    default: {
      const text = (e.textContent ?? "").slice(0, TEXT_CAP);
      return op[0] === "t" ? text.includes(op[1]) : op[0] === "r" ? (regex(op[1], op[2])?.test(text) ?? false) : false;
    }
  }
}

/** Plain CSS that goes on from an element: ` .x`, `> a`, `+ b`, `.also-this`. */
function onward(e: El, css: string): El[] {
  if (!/[\s>+~]/.test(css.replace(/\([^]*\)|\[[^]*?\]/g, ""))) return attempt(() => e.matches(`*${css}`), false) ? [e] : [];
  const up = e.parentElement;
  if (!up) return Array.from(attempt(() => e.querySelectorAll(`:scope${css}`), []));
  const nth = Array.from(up.children ?? []).indexOf(e) + 1;
  return Array.from(attempt(() => up.querySelectorAll(`:scope > :nth-child(${nth})${css}`), []));
}

/** Everything outside the given elements: their siblings, and their ancestors' siblings, up to <body>. */
function others(list: El[]): El[] {
  const out = new Set<El>();
  for (const e of list) {
    for (let n: El | null | undefined = e; n?.parentElement && !attempt(() => (n as El).matches("body"), true); n = n.parentElement) {
      for (const s of Array.from(n.parentElement.children ?? [])) {
        if (s === n || attempt(() => s.matches("script,style,link,head"), true)) continue;
        if (!list.some((k) => s === k || s.contains?.(k))) out.add(s);
      }
    }
  }
  return [...out];
}

function steps(list: El[], ops: readonly POp[], env?: Env): El[] {
  let out = list;
  for (const op of ops) {
    if (!out.length) return out;
    if (op[0] === "u") {
      const to = op[1];
      out = out.flatMap((e) => {
        let up: El | null | undefined = e;
        if (typeof to === "number") for (let i = 0; i < to && up; i++) up = up.parentElement;
        else up = attempt(() => e.parentElement?.closest?.(to), null);
        return up ? [up] : [];
      });
    } else if (op[0] === "s") out = out.flatMap((e) => onward(e, op[1]));
    else if (op[0] === "x") out = env ? out.flatMap((e) => attempt(() => env.xpath(e, op[1]), [])) : [];
    else if (op[0] === "o") out = others(out);
    else {
      out = out.filter((e) => test(e, op, env));
      continue;
    }
    out = [...new Set(out)].slice(0, MAX_CANDIDATES);
  }
  return out;
}

/** Elements under `root` matching the CSS prefix and then every step in order. */
export function evaluate(root: Root, node: PNode, env?: Env): El[] {
  const css = node.c.startsWith(">") ? `:scope ${node.c}` : node.c;
  const found = attempt<ArrayLike<El>>(() => root.querySelectorAll(css), []);
  return found.length > MAX_CANDIDATES ? [] : steps(Array.from(found), node.o, env);
}
