// Procedural cosmetic filters (`host#?#css:has-text(..):has(..)`) -> a small JSON AST. Pure: no Chrome or Node APIs
// beyond RegExp. Grammar and runtime in docs/COMPILER-SPEC.md "Procedural cosmetic filters". Written from the filter syntax docs.
import { safeSelectors } from "./cosmetic.ts";

/** Text to compare with: a plain string, or a regular expression as [source, flags]. */
export type PMatch = string | [string, string];
/** One step after the CSS prefix. Steps up to "n" keep or drop a candidate; the rest move on to other elements. */
export type POp =
  | ["t", string] // text contains
  | ["r", string, string] // text matches a regex
  | ["h", PNode] // has a matching descendant
  | ["n", PNode] // does not itself match
  | ["l", number] // text is at least this long
  | ["c", "" | "::before" | "::after", string, PMatch] // computed style
  | ["a", PMatch, PMatch | null] // has an attribute (with this value)
  | ["u", number | string] // the n-th parent, or the closest ancestor matching a selector
  | ["s", string] // more plain CSS, starting from the element (`> a`, ` .x`, `:not(.y)`)
  | ["x", string] // XPath from the element
  | ["o"]; // everything else on the page: neither the element, nor inside it, nor around it
/** What to do with the elements instead of hiding them. */
export type PAct = ["remove"] | ["style", string] | ["attr", PMatch] | ["class", PMatch];
export interface PNode {
  c: string; // plain CSS prefix (`*` when the filter starts with a procedural step)
  o: POp[];
  p?: PMatch; // only while the page's path and query contain / match this
  m?: string; // only while this media query holds
  a?: PAct;
}
/** `k` is the filter body as written, so `host#@?#body` can switch it off. */
export type PRule = PNode & { k: string };
export interface Procedural {
  hide: Record<string, PRule[]>;
  unhide: Record<string, string[]>; // host -> filter bodies (`k`) not applied there
}

export const MAX_REGEX = 200;
const MAX_DEPTH = 3;
const PSEUDO = /^:(has-text|-abp-contains|has|-abp-has)\(/i;
/** uBlock Origin's own steps, read only in its lists. */
const UBO_PSEUDO =
  /^:(has-text|has|not|upward|matches-css(?:-before|-after)?|matches-path|matches-attr|matches-media|min-text-length|xpath|others|watch-attr|remove|style|remove-attr|remove-class)\(/;
// Anything procedural we do not implement (also inside the CSS prefix, e.g. `:not(:has-text(x))`).
const UNSUPPORTED = /:(?:xpath|matches-[a-z-]+|upward|remove(?:-attr|-class)?|style|contains|if|if-not|nth-ancestor|min-text-length|watch-attr|others|shadow|-js-[a-z-]+|-abp-[a-z-]+|has-text)\(/i;

/** Index of the `)` closing the `(` at `open`, skipping backslash escapes; -1 if unbalanced. */
function closeParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "\\") i++;
    else if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

const unquote = (s: string): string => (/^(["']).*\1$/s.test(s) && s.length > 1 ? s.slice(1, -1) : s);
/** `/regex/flags` or plain text; a string starting with "procedural-" is a skip reason. */
function matcher(raw: string): PMatch | { reason: string } {
  const rx = /^\/(.+)\/([a-z]*)$/s.exec(raw);
  if (!rx) return raw === "" || raw.length > MAX_REGEX ? { reason: "procedural-syntax" } : raw;
  if (rx[1].length > MAX_REGEX || !/^[imsu]*$/.test(rx[2])) return { reason: "procedural-regex" };
  try {
    new RegExp(rx[1], rx[2]);
  } catch {
    return { reason: "procedural-regex" };
  }
  return [rx[1], rx[2]];
}
const bad = (m: unknown): m is { reason: string } => typeof m === "object" && m !== null && "reason" in m;

/** Declarations we are willing to write into a page: no way out of the block, nothing fetched. */
export const safeStyle = (s: string): boolean => /^(?:\s*[a-z-]+\s*:[^{}@<\\;]+(?:;|$)\s*)+$/i.test(s) && !/url\s*\(|image-set|\/\*|expression/i.test(s);

/** Splits `a, b:has-text(x, y)` at its top-level commas. */
export function splitList(sel: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  let attr = false;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (attr && (c === '"' || c === "'")) quote = c;
    else if (c === "[") attr = true;
    else if (c === "]") attr = false;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0 && !attr) {
      out.push(sel.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(sel.slice(start).trim());
  return out;
}

const ACTIONS = new Set(["remove", "style", "remove-attr", "remove-class"]);

/** AST, or a skip reason. `ubo` also reads uBlock Origin's own steps. */
export function parseProcedural(sel: string, depth = 0, ubo = false): PNode | string {
  if (depth > MAX_DEPTH) return "procedural-unsupported";
  let css = "";
  const ops: POp[] = [];
  const node: PNode = { c: "", o: ops };
  let rest = ""; // plain CSS after a step
  let nest = 0;
  let quote = "";
  const endRest = (): string | undefined => {
    const s = rest.trimEnd();
    rest = "";
    if (s.trim() === "") return undefined;
    if (!ubo || UNSUPPORTED.test(s) || safeSelectors(`*${s}`)?.length !== 1) return "procedural-unsupported";
    ops.push(["s", s]);
    return undefined;
  };
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    const m = !quote && nest === 0 && c === ":" ? (ubo ? UBO_PSEUDO : PSEUDO).exec(sel.slice(i)) : null;
    const open = m ? i + m[0].length - 1 : -1;
    const close = m ? closeParen(sel, open) : -1;
    const name = m?.[1].toLowerCase() ?? "";
    // `:not(.plain)` and, in uBlock Origin's lists, `:has(.plain)` stay part of the CSS.
    const plain = ubo && m && close >= 0 && (name === "not" || name === "has") && !UNSUPPORTED.test(sel.slice(open, close + 1));
    if (!m || plain) {
      if (node.a) return "procedural-unsupported"; // nothing can follow an action
      let part = plain ? sel.slice(i, close + 1) : c;
      if (plain) i = close;
      else if (c === "\\") part += sel[++i] ?? "";
      else if (quote) quote = c === quote ? "" : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === "(" || c === "[") nest++;
      else if (c === ")" || c === "]") nest--;
      if (ops.length) {
        if (!ubo) return "procedural-unsupported"; // plain CSS after a procedural step (combinators etc.)
        rest += part;
      } else css += part;
      continue;
    }
    if (close < 0) return "procedural-syntax";
    if (node.a) return "procedural-unsupported";
    const why = endRest();
    if (why) return why;
    const arg = sel.slice(open + 1, close);
    i = close;
    if (ACTIONS.has(name)) {
      if (depth > 0) return "procedural-unsupported";
      if (name === "remove") node.a = ["remove"];
      else if (name === "style") {
        if (!safeStyle(arg)) return "procedural-style";
        node.a = ["style", arg.trim()];
      } else {
        const v = matcher(unquote(arg.trim()));
        if (bad(v)) return v.reason;
        node.a = [name === "remove-attr" ? "attr" : "class", v];
      }
    } else if (name === "has" || name === "-abp-has" || name === "not") {
      const inner = parseProcedural(arg.trim(), depth + 1, ubo);
      if (typeof inner === "string") return inner;
      if (inner.p !== undefined || inner.m !== undefined) return "procedural-unsupported";
      if (inner.o.length && (ubo ? /^[+~]/ : /^[>+~]/).test(inner.c)) return "procedural-unsupported"; // relative procedural inner
      ops.push([name === "not" ? "n" : "h", inner]);
    } else if (name === "has-text" || name === "-abp-contains") {
      const v = matcher(ubo ? unquote(arg) : arg);
      if (bad(v)) return v.reason;
      ops.push(typeof v === "string" ? ["t", v] : ["r", ...v]);
    } else if (name === "matches-path") {
      const v = matcher(unquote(arg.trim()));
      if (bad(v)) return v.reason;
      if (node.p !== undefined || depth > 0) return "procedural-unsupported";
      node.p = v;
    } else if (name === "matches-media") {
      if (!/^[\w\s():.,-]+$/.test(arg) || depth > 0) return "procedural-unsupported";
      node.m = arg.trim();
    } else if (name.startsWith("matches-css")) {
      const d = /^\s*([a-z-]+)\s*:\s*(.+?)\s*$/s.exec(arg);
      const v = d ? matcher(d[2]) : { reason: "procedural-syntax" };
      if (!d || bad(v)) return bad(v) ? v.reason : "procedural-syntax";
      ops.push(["c", name === "matches-css" ? "" : (name.replace("matches-css-", "::") as "::before" | "::after"), d[1], v]);
    } else if (name === "matches-attr") {
      const d = /^\s*("[^"]+"|\/.+?\/[a-z]*|[^=]+?)\s*(?:=\s*(.+?))?\s*$/s.exec(arg);
      if (!d) return "procedural-syntax";
      const [k, v] = [matcher(unquote(d[1])), d[2] === undefined ? null : matcher(unquote(d[2]))];
      if (bad(k) || bad(v)) return "procedural-syntax";
      ops.push(["a", k, v]);
    } else if (name === "min-text-length") {
      const n = Number(arg);
      if (!Number.isInteger(n) || n < 1) return "procedural-syntax";
      ops.push(["l", n]);
    } else if (name === "upward") {
      const n = Number(arg);
      if (Number.isInteger(n) && n > 0 && n < 256) ops.push(["u", n]);
      else {
        const s = unquote(arg.trim());
        if (UNSUPPORTED.test(s) || !safeSelectors(s)) return "procedural-unsupported";
        ops.push(["u", s]);
      }
    } else if (name === "xpath") {
      const s = unquote(arg.trim());
      if (s.length > 300) return "procedural-unsupported";
      ops.push(["x", s]);
    } else if (name === "others") ops.push(["o"]);
    // `:watch-attr(..)` only says which changes to look out for; the page script looks at those anyway.
    else if (name === "watch-attr") ops.push(["s", ""]);
  }
  if (nest !== 0 || quote) return "procedural-syntax";
  const why = endRest();
  if (why) return why;
  for (let i = ops.length - 1; i >= 0; i--) if (ops[i][0] === "s" && ops[i][1] === "") ops.splice(i, 1);
  css = css.trim();
  if (UNSUPPORTED.test(css)) return "procedural-unsupported";
  if (css !== "" && safeSelectors(css)?.length !== 1 && !(ubo && depth > 0 && safeSelectors(css))) return "unsafe-selector";
  node.c = css || (ops.length || node.p !== undefined || node.a ? "*" : "");
  return node;
}

/** False when the filter is plain CSS (native `:has()`). */
export const needsText = (n: PNode): boolean => n.p !== undefined || n.m !== undefined || n.a !== undefined || n.o.some((op) => op[0] !== "h" || needsText(op[1]));
