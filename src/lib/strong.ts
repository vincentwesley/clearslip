// Strong mode (an experiment, only in builds made with --strong): takes the ads out of YouTube's answers before the page
// receives them. Pure text in, text out; null means "nothing to change, pass it on as it came".
import { isPremium, pruneAds } from "./ytads";

/** The page's address, for a tab Strong mode may look into: YouTube's own pages, never an account or sign-in page. */
export function strongHost(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" && /^(?:www|m|music)\.youtube\.com$/.test(u.hostname) ? u.hostname : null;
  } catch {
    return null;
  }
}

/** What Chrome holds back for Clearslip: pages and the data calls that carry ads, nothing else. */
export const STRONG_PATTERNS = ["www", "m", "music"].flatMap((h) => [
  { urlPattern: `https://${h}.youtube.com/*`, resourceType: "Document" as const, requestStage: "Response" as const },
  ...["player", "next", "browse", "reel", "get_watch"].flatMap((p) =>
    (["Fetch", "XHR"] as const).map((resourceType) => ({ urlPattern: `https://${h}.youtube.com/youtubei/v1/${p}*`, resourceType, requestStage: "Response" as const })),
  ),
]);

export function cleanJson(text: string): string | null {
  const v: unknown = JSON.parse(text);
  return pruneAds(v) > 0 ? JSON.stringify(v) : null;
}

/** End of the JSON object that starts at `from` (which is `{`), or -1. */
function endOfObject(s: string, from: number): number {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      for (i++; i < s.length && s[i] !== '"'; i++) if (s[i] === "\\") i++;
    } else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** YouTube's first page: the two data objects written into it. Its program files and everything around them stay as they are. */
export function cleanHtml(html: string): string | null {
  const parts: { from: number; to: number; value: unknown }[] = [];
  for (const m of html.matchAll(/\bvar (?:ytInitialPlayerResponse|ytInitialData)\s*=\s*(?=\{)/g)) {
    const from = m.index + m[0].length;
    const to = endOfObject(html, from);
    if (to < 0) return null;
    parts.push({ from, to, value: JSON.parse(html.slice(from, to)) });
  }
  if (parts.some((p) => isPremium(p.value))) return null;
  let out = "";
  let at = 0;
  let removed = 0;
  for (const p of parts) {
    const n = pruneAds(p.value);
    if (!n) continue;
    removed += n;
    // Inside a <script>, "</" and "<!--" would end or change it; YouTube writes "<" as \u003c for the same reason.
    out += html.slice(at, p.from) + JSON.stringify(p.value).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
    at = p.to;
  }
  return removed ? out + html.slice(at) : null;
}
