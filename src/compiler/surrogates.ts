// Redirect surrogates and the list names that map to them: ours (static/surrogates/, MIT, written from scratch), and for the
// uBlock Origin lists also a few of uBlock Origin's own (vendor/ubo/, GPL-3.0, copied to dist/ubo/res/).
import type { DnrRule, ListId } from "./types.ts";

const SCRIPT = ["script"];
const IMAGE = ["image"];
const MEDIA = ["media", "xmlhttprequest", "other"];
const TEXT = ["xmlhttprequest", "other"];

/** Surrogate file -> resource types it can stand in for. */
export const SURROGATES: Record<string, string[]> = {
  "noop.js": SCRIPT,
  "noop.txt": TEXT,
  "1x1.gif": IMAGE,
  "googletag.js": SCRIPT,
  "google-ima.js": SCRIPT,
};

/** uBlock Origin's files (vendor/ubo/uBlock/src/web_accessible_resources/) that its lists ask for by name. */
export const UBO_SURROGATES: Record<string, string[]> = {
  "2x2.png": IMAGE,
  "3x2.png": IMAGE,
  "32x32.png": IMAGE,
  "adthrive_abd.js": SCRIPT,
  "amazon_ads.js": SCRIPT,
  "amazon_apstag.js": SCRIPT,
  "doubleclick_instream_ad_status.js": SCRIPT,
  empty: TEXT,
  "fingerprint2.js": SCRIPT,
  "fingerprint3.js": SCRIPT,
  "google-analytics_analytics.js": SCRIPT,
  "google-analytics_cx_api.js": SCRIPT,
  "google-analytics_ga.js": SCRIPT,
  "googlesyndication_adsbygoogle.js": SCRIPT,
  "hd-main.js": SCRIPT,
  "nitropay_ads.js": SCRIPT,
  "nobab2.js": SCRIPT,
  "nofab.js": SCRIPT,
  "noop-0.1s.mp3": MEDIA,
  "noop-1s.mp4": MEDIA,
  "noop-vast2.xml": TEXT,
  "noop-vast3.xml": TEXT,
  "noop-vmap1.xml": TEXT,
  "noop.css": ["stylesheet"],
  "noop.html": ["sub_frame"],
  "optimizely.js": SCRIPT,
  "outbrain-widget.js": SCRIPT,
  "popads.js": SCRIPT,
  "prebid-ads.js": SCRIPT,
  "scorecardresearch_beacon.js": SCRIPT,
  "sensors-analytics.js": SCRIPT,
};
const UBO = "ubo/res/";

/** `$redirect=NAME` (any `:priority` suffix removed) -> surrogate file. Any other NAME is skipped. */
const ALIASES: Record<string, string> = {
  noopjs: "noop.js",
  "noop.js": "noop.js",
  "noop.txt": "noop.txt",
  nooptext: "noop.txt",
  "1x1.gif": "1x1.gif",
  "1x1-transparent.gif": "1x1.gif",
  "googletagservices_gpt.js": "googletag.js",
  "googletagservices.com/gpt.js": "googletag.js",
  "googletagservices-gpt": "googletag.js",
  "google-ima.js": "google-ima.js",
  "google-ima3": "google-ima.js",
};
/** Other names for uBlock Origin's files, as its js/redirect-resources.js has them. */
const UBO_ALIASES: Record<string, string> = {
  "2x2-transparent.png": "2x2.png",
  "3x2-transparent.png": "3x2.png",
  "32x32-transparent.png": "32x32.png",
  "amazon-adsystem.com/aax2/amzn_ads.js": "amazon_ads.js",
  "doubleclick.net/instream/ad_status.js": "doubleclick_instream_ad_status.js",
  "google-analytics.com/analytics.js": "google-analytics_analytics.js",
  "googletagmanager_gtm.js": "google-analytics_analytics.js",
  "googletagmanager.com/gtm.js": "google-analytics_analytics.js",
  "google-analytics.com/cx/api.js": "google-analytics_cx_api.js",
  "google-analytics.com/ga.js": "google-analytics_ga.js",
  "fuckadblock.js-3.2.0": "nofab.js",
  "noopmp3-0.1s": "noop-0.1s.mp3",
  "noopmp4-1s": "noop-1s.mp4",
  "noopvast-2.0": "noop-vast2.xml",
  "noopvast-3.0": "noop-vast3.xml",
  "noopvmap-1.0": "noop-vmap1.xml",
  noopframe: "noop.html",
  "popads.net.js": "popads.js",
  "scorecardresearch.com/beacon.js": "scorecardresearch_beacon.js",
  "widgets.outbrain.com/outbrain.js": "outbrain-widget.js",
};

/** The surrogate a filter names, as `surrogatePath` and `surrogateTypes` want it. Only uBlock Origin's own lists get its files. */
export const surrogateFor = (value: string, list?: ListId): string | undefined => {
  const name = value.split(":")[0].toLowerCase();
  if (Object.hasOwn(ALIASES, name)) return ALIASES[name];
  if (list !== "ublock" && list !== "cookies") return undefined;
  const file = Object.hasOwn(UBO_ALIASES, name) ? UBO_ALIASES[name] : name;
  return Object.hasOwn(UBO_SURROGATES, file) ? UBO + file : undefined;
};
export const surrogateTypes = (file: string): string[] => (file.startsWith(UBO) ? UBO_SURROGATES[file.slice(UBO.length)] : SURROGATES[file]);
/** Where the file is inside the extension. */
export const surrogatePath = (file: string): string => (file.startsWith(UBO) ? `/${file}` : `/surrogates/${file}`);

const MIME: Record<string, string> = { txt: "text/plain", xml: "text/xml", mp3: "audio/mpeg", mp4: "video/mp4" };
/**
 * A page that fetches an address itself can read where the answer came from. For a file inside the extension that is the
 * extension's own address, whose id Chrome makes from the folder's path: different on every PC, the same on every site, so any
 * site could recognise the person by it. Rules that work on every site therefore answer a fetch with the file's content in the
 * address (`data:`) instead. Rules for a few named sites keep the file, because a site's security policy may refuse `data:`.
 */
export function hideId(rules: readonly DnrRule[], read: (path: string) => Uint8Array): DnrRule[] {
  return rules.map((r) => {
    const to = r.action.redirect;
    if (!to || !("extensionPath" in to) || r.condition.initiatorDomains || !r.condition.resourceTypes?.some((t) => t === "xmlhttprequest" || t === "other")) return r;
    const body = read(to.extensionPath);
    const type = MIME[/\.(\w+)$/.exec(to.extensionPath)?.[1] ?? "txt"];
    const url = `data:${type}${body.length ? `;base64,${btoa(String.fromCharCode(...body))}` : ","}`;
    return { ...r, action: { type: "redirect", redirect: { url } } };
  });
}
