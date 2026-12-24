// Procedural cosmetic filters (`host#?#css:has-text(..):has(..)`) -> a small JSON AST. Pure: no Chrome or Node APIs
// beyond RegExp. Grammar and runtime in docs/COMPILER-SPEC.md "Procedural cosmetic filters". Written from the filter syntax docs.
import { safeSelectors } from "./cosmetic.ts";

/** One step after the CSS prefix: keep candidates whose text contains a string / matches a regex / that have a matching descendant. */
export type POp = ["t", string] | ["r", string, string] | ["h", PNode];
export interface PNode {
  c: string; // plain CSS prefix (`*` when the filter starts with a procedural step)
  o: POp[];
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
// Anything procedural we do not implement (also inside the CSS prefix, e.g. `:not(:has-text(x))`).
const UNSUPPORTED = /:(?:xpath|matches-[a-z-]+|upward|remove|style|contains|if|if-not|nth-ancestor|min-text-length|watch-attr|others|-js-[a-z-]+|-abp-[a-z-]+|has-text)\(/i;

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

/** AST, or a skip reason. */
export function parseProcedural(sel: string, depth = 0): PNode | string {
  if (depth > MAX_DEPTH) return "procedural-unsupported";
  let css = "";
  const ops: POp[] = [];
  let nest = 0;
  let quote = "";
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    const m = !quote && nest === 0 && c === ":" ? PSEUDO.exec(sel.slice(i)) : null;
    if (!m) {
      if (ops.length) return "procedural-unsupported"; // plain CSS after a procedural step (combinators etc.)
      css += c;
      if (c === "\\") css += sel[++i] ?? "";
      else if (quote) quote = c === quote ? "" : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === "(" || c === "[") nest++;
      else if (c === ")" || c === "]") nest--;
      continue;
    }
    const open = i + m[0].length - 1;
    const close = closeParen(sel, open);
    if (close < 0) return "procedural-syntax";
    const arg = sel.slice(open + 1, close);
    const name = m[1].toLowerCase();
    if (name === "has" || name === "-abp-has") {
      const inner = parseProcedural(arg.trim(), depth + 1);
      if (typeof inner === "string") return inner;
      if (inner.o.length && /^[>+~]/.test(inner.c)) return "procedural-unsupported"; // relative procedural inner
      ops.push(["h", inner]);
    } else {
      const rx = /^\/(.+)\/([a-z]*)$/s.exec(arg);
      if (rx) {
        if (rx[1].length > MAX_REGEX || !/^[imsu]*$/.test(rx[2])) return "procedural-regex";
        try {
          new RegExp(rx[1], rx[2]);
        } catch {
          return "procedural-regex";
        }
        ops.push(["r", rx[1], rx[2]]);
      } else if (arg === "" || arg.length > MAX_REGEX) return "procedural-syntax";
      else ops.push(["t", arg]);
    }
    i = close;
  }
  if (nest !== 0 || quote) return "procedural-syntax";
  css = css.trim();
  if (UNSUPPORTED.test(css)) return "procedural-unsupported";
  if (css !== "" && safeSelectors(css)?.length !== 1) return "unsafe-selector";
  return { c: css || (ops.length ? "*" : ""), o: ops };
}

/** True when no step matches text, so the filter is plain CSS (native `:has()`). */
export const needsText = (n: PNode): boolean => n.o.some((op) => op[0] !== "h" || needsText(op[1]));
