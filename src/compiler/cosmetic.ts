// Cosmetic filters (element hiding) -> generic CSS + per-host selector tables. Pure: no Chrome or Node APIs.
import { expandDomain } from "./domains.ts";
import { needsText, parseProcedural, splitList, type PNode, type Procedural } from "./procedural.ts";
import type { ListInput } from "./types.ts";

/** Compact per-host table; see docs/COMPILER-SPEC.md "Cosmetic filtering". */
export interface Specific {
  hide: Record<string, string[]>; // host -> selectors hidden on it and its subdomains
  unhide: Record<string, string[]>; // selectors not hidden at all on host: `host#@#sel`, or `~host##sel` (rule has no positive domain)
  notHide: Record<string, string[]>; // `a.com,~host##sel`: sel not hidden on ~host (removed from specific `hide` only)
  genericOff: Record<string, string[]>; // host -> the subset of its `unhide` selectors that are in the generic list
  noGeneric: string[]; // `@@||host^$generichide`
  noCosmetic: string[]; // `@@||host^$elemhide`
}

export interface CosmeticReport {
  generic: number;
  specificHosts: number;
  specificRules: number;
  proceduralRules: number;
  exceptions: number;
  noGeneric: number;
  noCosmetic: number;
  skipped: Record<string, number>;
}

export interface CosmeticResult {
  generic: string[];
  specific: Specific;
  procedural: Procedural;
  report: CosmeticReport;
}

type Line =
  | { kind: "hide" | "unhide"; domains: string[]; notDomains: string[]; selectors: string[] }
  | { kind: "proc"; domains: string[]; notDomains: string[]; node: PNode; key: string; exception: boolean }
  | { kind: "many"; lines: Line[] }
  | { kind: "noGeneric" | "noCosmetic"; hosts: string[] }
  | { kind: "skip"; reason: string };

const PROCEDURAL =
  /:(?:has-text|xpath|matches-[a-z-]+|upward|remove(?:-attr|-class)?|shadow|style|contains|if|if-not|nth-ancestor|min-text-length|watch-attr|others|-js-[a-z-]+)\(|:-abp-/i;
/** `@@||host^$generichide`, and the short names and `@@*$ghide,domain=a|b` that uBlock Origin's lists use. */
const NET_FLAG = /^@@(?:\|\|([a-z0-9][a-z0-9.-]*(?:\.\*)?)\^?|\*)\$(generichide|elemhide|ghide|ehide)(?:,(?:domain|from)=([^,]+))?$/i;
const DOMAINS = /^[a-z0-9._*~,-]*$/i;

/**
 * Splits a selector list at top-level commas and rejects anything that could break out of the selector
 * position of `selector{...}` or swallow the next rule: braces, comments, `@`, `<`, control characters,
 * backslash-newline, unbalanced quotes/brackets. Returns null when unsafe.
 */
export function safeSelectors(raw: string): string[] | null {
  // eslint-disable-next-line no-control-regex
  if (/[{}@<\x00-\x1f\x7f]|\/\*|\*\/|\\[\r\n]|url\(/i.test(raw)) return null; // unquoted url( tokens desync the balance check
  const out: string[] = [];
  const stack: string[] = [];
  let quote = "";
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === "\\") {
      if (++i >= raw.length) return null; // trailing backslash would escape the `{` that follows
    } else if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") stack.push(c === "(" ? ")" : "]");
    else if (c === ")" || c === "]") {
      if (stack.pop() !== c) return null;
    } else if (c === "," && stack.length === 0) {
      out.push(raw.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (quote || stack.length) return null;
  out.push(raw.slice(start).trim());
  return out.every((s) => s !== "") ? out : null;
}

/** One list line -> a cosmetic line, a skip with reason, or null when it is not a cosmetic filter. */
export function parseCosmetic(rawLine: string, ubo = false): Line | null {
  const raw = rawLine.trim();
  if (raw === "" || raw.startsWith("!") || raw.startsWith("[") || raw.startsWith("/")) return null;
  const flag = NET_FLAG.exec(raw);
  if (flag) {
    const hosts = (flag[3]?.split("|") ?? [flag[1] ?? ""]).map(expandDomain);
    if (flag[1] && flag[3]) return null; // a page on one site framed by another: neither host alone
    if (!hosts.length || hosts.some((h) => h === null)) return null;
    return { kind: /^g/i.test(flag[2]) ? "noGeneric" : "noCosmetic", hosts: hosts.flat() as string[] };
  }
  const hash = raw.indexOf("#");
  if (hash < 0) return null;
  const domainPart = raw.slice(0, hash);
  const op = /^#[@?$%]*#/.exec(raw.slice(hash));
  if (!op || !DOMAINS.test(domainPart)) return null; // network filter that merely contains '#'
  const sel = raw.slice(hash + op[0].length);
  const skip = (reason: string): Line => ({ kind: "skip", reason });
  const isProc = op[0] === "#?#" || op[0] === "#@?#";
  if (op[0].includes("?") && !isProc) return skip("procedural");
  if (op[0].includes("$") || op[0].includes("%") || sel.startsWith("+js(")) return skip("scriptlet");
  if (sel.startsWith("^")) return skip("html-filter");
  const steps = isProc || (ubo && PROCEDURAL.test(sel));
  if (!steps && PROCEDURAL.test(sel)) return skip("procedural");
  if (ubo && steps) {
    const list = splitList(sel);
    if (list.length > 1) return { kind: "many", lines: list.map((x) => parseCosmetic(`${domainPart}${op[0]}${x}`, true)).filter((x) => x !== null) };
  }
  let node: PNode | undefined;
  let css = sel;
  if (steps) {
    const p = parseProcedural(sel.trim(), 0, ubo);
    if (typeof p === "string") return skip(p);
    // `.a:style(b: c)` is an ordinary CSS rule.
    if (p.a?.[0] === "style" && !p.o.length && p.p === undefined && p.m === undefined) css = `${p.c}{${p.a[1]}}`;
    else if (needsText(p)) node = p;
  }

  const domains: string[] = [];
  const notDomains: string[] = [];
  for (const d of domainPart.split(",")) {
    if (d === "") continue;
    const neg = d.startsWith("~");
    const bare = neg ? d.slice(1) : d;
    const hs = expandDomain(bare);
    if (!hs) return skip(bare.includes("*") ? "entity-domain" : "domain-invalid");
    (neg ? notDomains : domains).push(...hs);
  }
  if (node) {
    if (domains.length === 0) return skip("procedural-generic");
    return { kind: "proc", domains, notDomains, node, key: sel.trim(), exception: op[0].startsWith("#@") };
  }
  // Plain CSS only (`:has()` with no text matching): ordinary selector, native :has().
  const selectors = css !== sel ? [css] : safeSelectors(isProc ? sel.replace(/:-abp-has\(/gi, ":has(") : sel);
  if (!selectors) return skip("unsafe-selector");
  return { kind: op[0] === "#@#" || op[0] === "#@?#" ? "unhide" : "hide", domains, notDomains, selectors };
}

const push = (m: Record<string, string[]>, host: string, sels: string[]) => {
  const a = (m[host] ??= []);
  for (const s of sels) if (!a.includes(s)) a.push(s);
};

export function compileCosmetic(lists: ListInput[]): CosmeticResult {
  const generic = new Set<string>();
  const globalUnhide = new Set<string>();
  const specific: Specific = { hide: {}, unhide: {}, notHide: {}, genericOff: {}, noGeneric: [], noCosmetic: [] };
  const procedural: Procedural = { hide: {}, unhide: {} };
  let proceduralRules = 0;
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);
  let specificRules = 0;
  let exceptions = 0;
  for (const l of lists) {
    const ubo = l.id === "ublock" || l.id === "cookies";
    const lines = l.text.split(/\r?\n/).flatMap((text) => {
      const r = parseCosmetic(text, ubo);
      return r?.kind === "many" ? r.lines : r ? [r] : [];
    });
    for (const r of lines) {
      if (r.kind === "many") continue; // lists hold no lists
      if (r.kind === "skip") skip(r.reason);
      else if (r.kind === "proc") {
        if (r.exception) {
          for (const d of r.domains) push(procedural.unhide, d, [r.key]);
          exceptions++;
        } else {
          for (const d of r.domains) {
            const a = (procedural.hide[d] ??= []);
            if (!a.some((x) => x.k === r.key)) {
              a.push({ k: r.key, ...r.node });
              proceduralRules++;
            }
          }
          for (const d of r.notDomains) push(procedural.unhide, d, [r.key]);
        }
      } else if ("hosts" in r) {
        for (const h of r.hosts) if (!specific[r.kind].includes(h)) specific[r.kind].push(h);
        exceptions++;
      } else if (r.kind === "unhide") {
        if (r.domains.length === 0 && r.notDomains.length > 0) {
          skip("exception-negated-only");
          continue;
        }
        exceptions++;
        if (r.domains.length === 0) r.selectors.forEach((s) => globalUnhide.add(s));
        for (const d of r.domains) push(specific.unhide, d, r.selectors);
      } else {
        if (r.domains.length === 0 && r.selectors.some((s) => ANYTHING.test(s))) {
          skip("any-element");
          continue;
        }
        if (r.domains.length === 0) {
          r.selectors.forEach((s) => generic.add(s));
          for (const d of r.notDomains) push(specific.unhide, d, r.selectors); // generic rule that excludes a host
        } else {
          for (const d of r.notDomains) push(specific.notHide, d, r.selectors);
        }
        for (const d of r.domains) {
          specificRules += r.selectors.length;
          push(specific.hide, d, r.selectors);
        }
      }
    }
  }
  for (const [h, sels] of Object.entries(specific.hide)) {
    const kept = sels.filter((s) => !globalUnhide.has(s));
    if (kept.length) specific.hide[h] = kept;
    else delete specific.hide[h];
  }
  const final = [...generic].filter((s) => !globalUnhide.has(s));
  const inGeneric = new Set(final);
  for (const [h, sels] of Object.entries(specific.unhide)) {
    const off = sels.filter((s) => inGeneric.has(s));
    if (off.length) specific.genericOff[h] = off;
  }
  return {
    generic: final,
    specific,
    procedural,
    report: {
      generic: final.length,
      specificHosts: Object.keys(specific.hide).length,
      specificRules,
      proceduralRules,
      exceptions,
      noGeneric: specific.noGeneric.length,
      noCosmetic: specific.noCosmetic.length,
      skipped,
    },
  };
}

const PLAIN = /^[.#]-?[A-Za-z_][\w-]*$/;
const HIDE = "{display:none!important}";
/**
 * One rule per selector, so a selector the browser rejects cannot disable the others. Only plain names (`.ad-box`, `#ad`), which
 * no browser rejects and which are most of the list, share a rule, 100 at a time: that is a third of the text to send to every page
 * and to read there. (One rule for all would not do: Chrome ignores what comes after the 8,192nd.) An entry may bring its own
 * block (`.a{b:c}`); what stands before it stays before it.
 */
export function toCss(selectors: readonly string[]): string {
  const out: string[] = [];
  let names: string[] = [];
  const flush = () => {
    if (names.length) out.push(names.join(",") + HIDE);
    names = [];
  };
  for (const s of selectors) {
    if (PLAIN.test(s)) {
      if (names.push(s) === 100) flush();
    } else if (s.endsWith("}")) {
      flush();
      out.push(s);
    } else out.push(s + HIDE);
  }
  flush();
  return out.join("\n");
}
/** `#x ~ *` on every site: Chrome would have to try it on each element of each page (4 ms of the 11 ms that all 13,900 rules take together). */
const ANYTHING = /(?:^|[\s>+~])\*$/;
