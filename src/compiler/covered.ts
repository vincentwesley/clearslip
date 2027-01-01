import type { Filter } from "./types.ts";

// `$redirect-rule` answers a request with a stand-in file only when another filter blocks that request. Chrome's rules can't look at each
// other, so the question is settled here: a redirect-rule stays only if a blocking filter covers the same address, and only for the
// requests that filter blocks. Without this, `*/assets.sidearmsports.com/$script,redirect-rule=noopjs` would empty the scripts that
// college sports sites run on.

const escape = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
const END = "(?:[^a-z0-9_.%-]|$)";

/** A `urlFilter` as a RegExp, with Chrome's meaning of `||`, `|`, `^` and `*`. */
export function filterRegex(pattern: string, matchCase = false): RegExp {
  let p = pattern;
  let head = "";
  if (p.startsWith("||")) [head, p] = ["^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?", p.slice(2)];
  else if (p.startsWith("|")) [head, p] = ["^", p.slice(1)];
  const tail = p.endsWith("|") ? "$" : "";
  if (tail) p = p.slice(0, -1);
  return new RegExp(head + p.split("*").map((x) => x.split("^").map(escape).join(END)).join(".*") + tail, matchCase ? "" : "i");
}

/** One address the pattern matches. A pattern without a host of its own gets one no list knows. */
export function sampleUrl(pattern: string): string {
  const body = pattern.replace(/\|$/, "").replace(/\^$/, "/").replace(/\^/g, "/").replace(/\*/g, "x");
  if (body.startsWith("||")) return `https://${body.slice(2)}${/^\|\|[^/]+$/.test(body) ? "/" : ""}`;
  if (/^\|?https?:\/\//.test(body)) return body.replace(/^\|/, "");
  return `https://clearslip.invalid/${body.replace(/^\|?\/?/, "")}`;
}

const within = (host: string, list: string[]): boolean => list.some((d) => host === d || host.endsWith(`.${d}`));
/** Blocks `rule`'s requests on every site `rule` is for. */
function applies(block: Filter, rule: Filter): boolean {
  if (block.thirdParty !== null && rule.thirdParty !== null && block.thirdParty !== rule.thirdParty) return false;
  if (block.types.length ? !rule.types.every((t) => block.types.includes(t)) : rule.types.some((t) => block.notTypes.includes(t))) return false;
  if (block.domains.length && !(rule.domains.length && rule.domains.every((d) => within(d, block.domains)))) return false;
  if (rule.domains.some((d) => within(d, block.notDomains))) return false;
  return !block.methods && !block.notMethods && !block.to && !block.notTo;
}

/** Redirect-rules narrowed to what is blocked, and the ones left out because nothing blocks their address. */
export function coverRedirectRules(filters: Filter[]): { kept: Filter[]; uncovered: Filter[] } {
  const blocks = filters
    .filter((f) => !f.exception && !f.removeParam && !f.redirect?.rule && f.kind === "url" && f.pattern)
    .map((f) => ({ f, literal: (f.matchCase ? f.pattern : f.pattern.toLowerCase()).split(/[*^|]+/).reduce((a, b) => (b.length > a.length ? b : a), "") }));
  const uncovered: Filter[] = [];
  const kept = filters.flatMap((f): Filter[] => {
    if (!f.redirect?.rule || f.exception) return [f];
    const url = sampleUrl(f.pattern);
    const low = url.toLowerCase();
    const found = f.kind === "url" ? blocks.filter((b) => b.literal && low.includes(b.literal.toLowerCase()) && applies(b.f, f) && filterRegex(b.f.pattern, b.f.matchCase).test(url)) : [];
    if (!found.length) {
      uncovered.push(f);
      return [];
    }
    const best = found.find((b) => b.f.thirdParty === null && !b.f.notDomains.length) ?? found[0];
    return [{ ...f, thirdParty: f.thirdParty ?? best.f.thirdParty, notDomains: [...new Set([...f.notDomains, ...(f.domains.length ? [] : best.f.notDomains)])] }];
  });
  return { kept, uncovered };
}
