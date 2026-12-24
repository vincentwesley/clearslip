// "Report a problem": pure builders, no chrome.*. Only the page host is ever included, never a path, query or video.
// The text is only copied; the person sends it to Vin themselves.
import { hostFromUrl } from "./site";

export interface DiagnosticsInput {
  version: string;
  mode: string | undefined;
  paused: boolean;
  browser: string;
  pageUrl: string | undefined;
  blocked: number;
  hosts: number;
  /** How YouTube is doing (lib/ytstatus.ts), on YouTube only. */
  youtube?: string;
  /** Which YouTube engine runs, and how old its rules are. */
  engine?: string;
}

export const MAX_DIAGNOSTICS = 1500;

/** The kind of YouTube page, as one of these words; the address itself never goes in. */
function pageKind(url: string | undefined): string {
  const first = /^https?:\/\/[^/]+\/([a-z]+)/.exec(url ?? "")?.[1] ?? "home";
  return { watch: "video", shorts: "Short", live: "live", embed: "embedded video", home: "home page", results: "search" }[first] ?? "other page";
}

export function buildDiagnostics(d: DiagnosticsInput): string {
  const host = hostFromUrl(d.pageUrl) ?? "(not a web page)";
  const text = [
    `Clearslip: ${d.version}`,
    `Mode: ${d.mode === "detail" || d.mode === "compact" ? d.mode : "unknown"}`,
    `Paused on this site: ${d.paused ? "yes" : "no"}`,
    `Browser: ${d.browser}`,
    `Page host: ${host}`,
    `Blocked on this page: ${d.blocked} requests from ${d.hosts} sources`,
    ...(d.youtube ? [`YouTube: ${d.youtube} (${pageKind(d.pageUrl)})`] : []),
    ...(d.engine ? [`YouTube engine: ${d.engine}`] : []),
  ].join("\n");
  return text.slice(0, MAX_DIAGNOSTICS);
}

export function browserName(
  nav: { userAgentData?: { brands: { brand: string; version: string }[] }; userAgent: string },
): string {
  const b = nav.userAgentData?.brands.find((x) => !/not.?a.?brand/i.test(x.brand) && x.brand !== "Chromium") ?? nav.userAgentData?.brands.find((x) => x.brand === "Chromium");
  if (b) return `${b.brand} ${b.version}`;
  return /(Edg|Chrome)\/([\d.]+)/.exec(nav.userAgent)?.slice(1).join(" ") ?? "unknown";
}
