// Which of uBlock Origin's page scripts a frame needs (dist/ubo/sites.json, made by scripts/ubo-build.ts). Pure.
import { hostSuffixes } from "./site";

export interface SiteFile {
  js: string;
  world: "MAIN" | "ISOLATED";
  list: "ublock" | "cookies";
}
export interface SiteIndex {
  files: SiteFile[];
  /** Host, `name.*` (a name under any ending) or `host>>` (a host and every frame inside its pages) -> indexes into `files`. */
  hosts: Record<string, number[]>;
}

const isIp = (h: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);

/** `www.example.co.uk` -> the `name.*` forms a list could mean by it: `www.example.*`, `example.*` (and `example.co.*`). */
export function entityNames(host: string): string[] {
  if (isIp(host)) return [];
  const p = host.split(".");
  const out: string[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    out.push(`${p.slice(i, -1).join(".")}.*`);
    if (i < p.length - 2 && p[p.length - 2].length < 4) out.push(`${p.slice(i, -2).join(".")}.*`);
  }
  return [...new Set(out)];
}

/** The files for a frame on `host`, inside pages of `around` (the site in the address bar, the frame's parent), in index order. */
export function filesFor(index: SiteIndex, lists: readonly string[], host: string, around: readonly string[] = []): SiteFile[] {
  const keys = [...hostSuffixes(host), ...entityNames(host), ...[host, ...around].flatMap(hostSuffixes).map((h) => `${h}>>`)];
  const found = new Set(keys.flatMap((k) => (Object.hasOwn(index.hosts, k) ? index.hosts[k] : [])));
  return [...found].sort((a, b) => a - b).map((i) => index.files[i]).filter((f) => lists.includes(f.list));
}

export const SITE_PREFIX = "clearslip-site-";
/** Hosts kept ready at once. Chrome takes about 0.7 ms longer to add a host for every one that is already there. */
export const MAX_READY = 30;
/** Marks a frame where the registered scripts ran, in Clearslip's own world, which the page can't see. */
export const MARK_FILE = "ubo/ran.js";

/** Registrations that run a host's files before the page's own code: one per world. */
export const registrationsFor = (host: string, files: readonly SiteFile[]) =>
  (["ISOLATED", "MAIN"] as const).flatMap((world) => {
    const js = files.filter((f) => f.world === world).map((f) => f.js);
    if (world === "ISOLATED") js.unshift(MARK_FILE);
    return js.length
      ? [{
          id: `${SITE_PREFIX}${world}-${host}`,
          js,
          matches: [`*://${host}/*`],
          runAt: "document_start" as const,
          allFrames: true,
          matchOriginAsFallback: true,
          persistAcrossSessions: false, // in memory only: which sites were visited is nobody's business tomorrow
          world,
        }]
      : [];
  });
export const hostOfId = (id: string): string | undefined => /^clearslip-site-(?:MAIN|ISOLATED)-(.+)$/.exec(id)?.[1];
