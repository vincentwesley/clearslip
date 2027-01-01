import { asciiHost, expandDomain, NON_ASCII } from "./domains.ts";
import { re2Safe } from "./re2.ts";
import { surrogateFor, surrogateTypes } from "./surrogates.ts";
import type { Filter, ListId, ParseResult } from "./types.ts";

export { ENTITY_TLDS } from "./domains.ts";
export { re2Cost, RE2_COST_MAX } from "./re2.ts";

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
  "replace", "header", "generichide", "ghide", "elemhide", "ehide", "shide", "specifichide", "genericblock",
  "inline-script", "inline-font", "empty", "mp4", "permissions", "urltransform", "uritransform", "urlskip", "ipaddress", "cname",
]);

/** `$all`: everything a page asks for, and the page itself (uBlock Origin uses it for scam and malware sites). */
const ALL_TYPES = [...new Set(Object.values(TYPE_MAP))];

/** The request methods Chrome's rules know. */
const METHODS = new Set(["connect", "delete", "get", "head", "options", "patch", "post", "put"]);

const OPTIONS_RE = /^[~a-z0-9_-]+(=[^,]*)?(,[~a-z0-9_-]+(=[^,]*)?)*$/i;
const COSMETIC_RE = /#[@?$%]*#/;
const POPUP_HOST_RE = /^\|\|[a-z0-9.-]+\^?$/i;

/** Splits a leading `~` (negation) off an option name or domain. */
const splitNeg = (s: string): [boolean, string] => (s.startsWith("~") ? [true, s.slice(1)] : [false, s]);

const fail = (reason: string): ParseResult => ({ ok: false, reason });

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
    else if (key === "all" && !neg && !exception) f.types.push(...ALL_TYPES);
    else if (key === "domain" || key === "from" || key === "to" || key === "denyallow") {
      if (neg) return fail(`option-${key}`);
      for (const d of value.split("|")) {
        if (d === "") continue;
        const [n, bare] = splitNeg(d);
        const hs = expandDomain(bare);
        if (!hs) return fail(bare.includes("*") ? "domain-entity" : "domain-invalid");
        if (key === "to") (n ? (f.notTo ??= []) : (f.to ??= [])).push(...hs);
        else if (key === "denyallow") (f.notTo ??= []).push(...hs); // these addresses are not blocked
        else (n ? f.notDomains : f.domains).push(...hs);
      }
    } else if (key === "redirect" || key === "redirect-rule") {
      const file = neg || exception ? undefined : surrogateFor(value, list);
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
    const can = surrogateTypes(f.redirect.file);
    f.types = (f.types.length ? f.types.filter((t) => can.includes(t)) : can).filter((t) => !f.notTypes.includes(t));
    if (f.types.length === 0) return fail("redirect-type");
    // `redirect-rule` answers only requests that another filter blocks. Chrome can't say that, so one without an address of its
    // own would answer every script or picture on the site.
    if (f.redirect.rule && /^\**$/.test(body)) return fail("redirect-rule-any");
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
    if (/\/\$[~a-z0-9_-]+(?:[=,]|$)/i.test(src)) return fail("option-syntax"); // `/regex/$option=/another regex/`, which the options pattern doesn't read
    if (!re2Safe(src, f.matchCase)) return fail("regex-unsupported");
    f.kind = "regex";
    f.pattern = src;
  } else {
    const p = fixPattern(body);
    if (p === null) return fail("non-ascii");
    const inner = p.replace(/^\|\|?/, "").replace(/\|$/, ""); // pattern without its anchors
    if (p.startsWith("||*") || /\s/.test(p) || inner.includes("|")) return fail("invalid-pattern");
    const wildcardOnly = /^\*+$/.test(p);
    f.pattern = f.matchCase ? p : p.toLowerCase();
    if ((p === "" || wildcardOnly) && f.domains.length === 0 && !f.to && !f.removeParam) return fail("empty-pattern");
    if (wildcardOnly) f.pattern = "";
  }
  return { ok: true, filter: f };
}
