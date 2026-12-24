import { SURROGATES, surrogateFor } from "./surrogates.ts";
import type { Filter, ListId, ParseResult } from "./types.ts";

export const TYPE_MAP: Record<string, string> = {
  script: "script",
  image: "image",
  stylesheet: "stylesheet",
  css: "stylesheet",
  xmlhttprequest: "xmlhttprequest",
  xhr: "xmlhttprequest",
  subdocument: "sub_frame",
  frame: "sub_frame",
  font: "font",
  media: "media",
  websocket: "websocket",
  ping: "ping",
  object: "object",
  "object-subrequest": "object",
  other: "other",
  document: "main_frame",
  doc: "main_frame",
};

const UNSUPPORTED = new Set([
  "queryprune", "csp", "popunder", "rewrite",
  "replace", "header", "generichide", "ghide", "elemhide", "ehide", "genericblock", "denyallow",
  "inline-script", "inline-font", "empty", "mp4", "all", "to", "permissions", "urltransform",
]);

/** The request methods Chrome's rules know. */
const METHODS = new Set(["connect", "delete", "get", "head", "options", "patch", "post", "put"]);

const OPTIONS_RE = /^[~a-z0-9_-]+(=[^,]*)?(,[~a-z0-9_-]+(=[^,]*)?)*$/i;
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
const NON_ASCII = /[\u0080-￿]/;
const COSMETIC_RE = /#[@?$%]*#/;
const POPUP_HOST_RE = /^\|\|[a-z0-9.-]+\^?$/i;

/** Splits a leading `~` (negation) off an option name or domain. */
const splitNeg = (s: string): [boolean, string] => (s.startsWith("~") ? [true, s.slice(1)] : [false, s]);

const fail = (reason: string): ParseResult => ({ ok: false, reason });

/** Lowercase + punycode a hostname; null if it is not a plain ASCII hostname afterwards. */
export function asciiHost(h: string): string | null {
  let host = h.toLowerCase();
  if (NON_ASCII.test(host)) {
    try {
      host = new URL(`http://${host}/`).hostname;
    } catch {
      return null;
    }
  }
  return HOST_RE.test(host) ? host : null;
}

/** `google.*` entity domains expand to these TLDs at compile time (the one place to edit). */
export const ENTITY_TLDS = ["com", "co.uk", "de", "fr", "it", "es", "ca", "com.au", "co.jp", "co.in", "com.br", "com.sg", "nl", "pl", "ru", "com.mx", "co.id", "com.tr"];

/** A domain from a filter's domain list as hosts: `a.com` -> [a.com], `google.*` -> google.<each TLD>; null if invalid. */
export function expandDomain(bare: string): string[] | null {
  const entity = bare.endsWith(".*");
  const base = entity ? bare.slice(0, -2) : bare;
  if (base.includes("*")) return null;
  const hosts = (entity ? ENTITY_TLDS.map((t) => `${base}.${t}`) : [base]).map(asciiHost);
  return hosts.every((h) => h !== null) ? hosts : null;
}

const ESC_WEIGHT: Record<string, number> = { w: 4, W: 4, s: 2, S: 2, D: 4, d: 1 };
const escWeight = (a: string): number => ESC_WEIGHT[a[1]] ?? 1;
const atomWeight = (a: string): number => {
  if (a.startsWith("\\")) return escWeight(a);
  if (!a.startsWith("[")) return 1;
  const items = a.slice(1, -1).replace(/^\^/, "").match(/\\.|[^\\]-[^\\]|[^\\]/g) ?? [];
  return items.reduce((s, t) => s + (t.startsWith("\\") ? escWeight(t) : 1), 0);
};

/**
 * Rough size of the compiled program: counted repetitions multiply the atom's weight, long alternations
 * add up. Chrome rejects a regex rule over its ~2 KB RE2 memory limit (`memoryLimitExceeded`), which
 * silently drops the rule. Calibrated against Chrome's isRegexSupported (see tests/e2e/differential.spec.ts).
 */
export function re2Cost(src: string): number {
  let worst = 0;
  for (const m of src.matchAll(/(\\.|\[(?:\\.|[^\]\\])*\]|[^\\])\{(\d+)(?:,(\d*))?\}/g)) {
    worst = Math.max(worst, atomWeight(m[1]) * Number(m[3] || m[2]));
  }
  for (const m of src.matchAll(/\(([^()]*\|[^()]*)\)/g)) worst = Math.max(worst, m[1].length);
  return worst;
}
export const RE2_COST_MAX = 60;

// RE2 has no lookaround or backreferences; Chrome also caps regex size.
function re2Safe(src: string): boolean {
  if (re2Cost(src) >= RE2_COST_MAX) return false;
  if (src.length > 1024 || /[^\x20-\x7e]/.test(src)) return false;
  if (/\(\?<?[=!]/.test(src) || /\\[1-9]|\\k</.test(src)) return false;
  if (/\{\d{4,}|,\d{4,}\}/.test(src)) return false;
  try {
    new RegExp(src);
  } catch {
    return false;
  }
  return true;
}

function fixPattern(p: string): string | null {
  if (!NON_ASCII.test(p)) return p;
  const m = /^(\|\|)([^/^*:?|]+)(.*)$/.exec(p);
  if (!m) return null;
  const host = asciiHost(m[2]);
  const rest = m[3];
  return host && !NON_ASCII.test(rest) ? m[1] + host + rest : null;
}

export function parseLine(rawLine: string, list: ListId): ParseResult | null {
  const raw = rawLine.trim();
  if (raw === "" || raw.startsWith("!") || /^\[adblock/i.test(raw)) return null; // not a filter line
  if (COSMETIC_RE.test(raw) && !raw.startsWith("/")) return fail("cosmetic");

  let body = raw;
  const exception = body.startsWith("@@");
  if (exception) body = body.slice(2);

  let opts = "";
  const di = body.lastIndexOf("$");
  if (di >= 0 && OPTIONS_RE.test(body.slice(di + 1))) {
    opts = body.slice(di + 1);
    body = body.slice(0, di);
  }

  const f: Filter = {
    raw, list, exception, kind: "url", pattern: "", types: [], notTypes: [], thirdParty: null,
    domains: [], notDomains: [], matchCase: false, important: false, badfilter: false, document: false,
  };

  let popup = false;
  for (const o of opts ? opts.split(",") : []) {
    const eq = o.indexOf("=");
    const name = (eq < 0 ? o : o.slice(0, eq)).toLowerCase();
    const value = eq < 0 ? "" : o.slice(eq + 1);
    const [neg, key] = splitNeg(name);
    if (key === "third-party" || key === "3p") f.thirdParty = !neg;
    else if (key === "first-party" || key === "1p") f.thirdParty = neg;
    else if (key === "match-case") f.matchCase = !neg;
    else if (key === "important") f.important = true;
    else if (key === "badfilter") f.badfilter = true;
    else if (key === "popup") popup ||= !neg;
    else if (key === "domain") {
      for (const d of value.split("|")) {
        if (d === "") continue;
        const [n, bare] = splitNeg(d);
        const hs = expandDomain(bare);
        if (!hs) return fail(bare.includes("*") ? "domain-entity" : "domain-invalid");
        (n ? f.notDomains : f.domains).push(...hs);
      }
    } else if (key === "redirect" || key === "redirect-rule") {
      const file = neg || exception ? undefined : surrogateFor(value);
      if (!file) return fail(`option-${key}`);
      f.redirect = { file, rule: key === "redirect-rule" };
    } else if (key === "removeparam") {
      if (neg || exception || !/^[\w.-]+$/.test(value)) return fail("option-removeparam"); // plain names only
      f.removeParam = value;
    } else if (key === "method") {
      const ms = value.toLowerCase().split("|").map(splitNeg);
      if (neg || ms.some(([, m]) => !METHODS.has(m)) || ms.some(([n]) => n !== ms[0][0])) return fail("option-method");
      if (ms[0][0]) f.notMethods = ms.map(([, m]) => m);
      else f.methods = ms.map(([, m]) => m);
    } else if (key in TYPE_MAP) {
      (neg ? f.notTypes : f.types).push(TYPE_MAP[key]);
    } else if (UNSUPPORTED.has(key)) return fail(`option-${key}`);
    else return fail("unknown-option");
  }

  // $document: exceptions become allowAllRequests; ~document is already the default.
  f.notTypes = f.notTypes.filter((t) => t !== "main_frame");
  if (exception && f.types.includes("main_frame")) {
    if (f.types.length > 1) return fail("document-mixed");
    f.document = true;
    f.types = [];
  }

  // $redirect: only the surrogate's own types; $removeparam: navigations unless the filter names types.
  if (f.redirect) {
    const can = SURROGATES[f.redirect.file];
    f.types = (f.types.length ? f.types.filter((t) => can.includes(t)) : can).filter((t) => !f.notTypes.includes(t));
    if (f.types.length === 0) return fail("redirect-type");
  } else if (f.removeParam && f.types.length === 0) f.types = ["main_frame", "sub_frame"];

  // $popup: DNR cannot tell a pop-up from any other top-level navigation, so it becomes a main_frame
  // rule. Blocks only for a whole host (`||host^`) and only third-party (a site's own pages stay
  // reachable); exceptions become a plain main_frame allow, never allowAllRequests.
  if (popup) {
    if (!exception && !POPUP_HOST_RE.test(body)) return fail("popup-pattern");
    f.types.push("main_frame");
    if (!exception) f.thirdParty ??= true;
  }

  if (body.length > 1 && body.startsWith("/") && body.endsWith("/")) {
    const src = body.slice(1, -1);
    if (!re2Safe(src)) return fail("regex-unsupported");
    f.kind = "regex";
    f.pattern = src;
  } else {
    const p = fixPattern(body);
    if (p === null) return fail("non-ascii");
    const inner = p.replace(/^\|\|?/, "").replace(/\|$/, ""); // pattern without its anchors
    if (p.startsWith("||*") || /\s/.test(p) || inner.includes("|")) return fail("invalid-pattern");
    const wildcardOnly = /^\*+$/.test(p);
    f.pattern = f.matchCase ? p : p.toLowerCase();
    if ((p === "" || wildcardOnly) && f.domains.length === 0 && !f.removeParam) return fail("empty-pattern");
    if (wildcardOnly) f.pattern = "";
  }
  return { ok: true, filter: f };
}
