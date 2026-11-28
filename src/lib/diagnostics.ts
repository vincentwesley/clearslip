// "Report a problem": pure builders, no chrome.*. Only the page host is ever included, never a path or query.
import { hostFromUrl } from "./site";

export interface DiagnosticsInput {
  version: string;
  mode: string | undefined;
  paused: boolean;
  browser: string;
  pageUrl: string | undefined;
  blocked: number;
  hosts: number;
}

const REPO_ISSUES = "https://github.com/vincentwesley/clearslip/issues/new";
export const MAX_DIAGNOSTICS = 1500;

export function buildDiagnostics(d: DiagnosticsInput): string {
  const host = hostFromUrl(d.pageUrl) ?? "(not a web page)";
  const text = [
    `Clearslip: ${d.version}`,
    `Mode: ${d.mode === "detail" || d.mode === "compact" ? d.mode : "unknown"}`,
    `Paused on this site: ${d.paused ? "yes" : "no"}`,
    `Browser: ${d.browser}`,
    `Page host: ${host}`,
    `Blocked on this page: ${d.blocked} requests from ${d.hosts} sources`,
  ].join("\n");
  return text.slice(0, MAX_DIAGNOSTICS);
}

/** Prefills the issue form (`site-broken.yml`): `host` and `diagnostics` are its field ids. */
export function reportUrl(pageUrl: string | undefined, diagnostics: string): string {
  const host = hostFromUrl(pageUrl) ?? "";
  const q = new URLSearchParams({ template: "site-broken.yml", title: host ? `Site broken: ${host}` : "Site broken", host, diagnostics });
  return `${REPO_ISSUES}?${q}`;
}

export function browserName(
  nav: { userAgentData?: { brands: { brand: string; version: string }[] }; userAgent: string },
): string {
  const b = nav.userAgentData?.brands.find((x) => !/not.?a.?brand/i.test(x.brand) && x.brand !== "Chromium") ?? nav.userAgentData?.brands.find((x) => x.brand === "Chromium");
  if (b) return `${b.brand} ${b.version}`;
  return /(Edg|Chrome)\/([\d.]+)/.exec(nav.userAgent)?.slice(1).join(" ") ?? "unknown";
}
