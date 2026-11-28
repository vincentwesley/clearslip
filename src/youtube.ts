// Runs inside YouTube's own pages (MAIN world), registered by the service worker on youtube.com
// (www, m, music) and youtube-nocookie.com, in every frame, unless the user switched the site off. It removes the ad schedule from the
// player's data before the player reads it, so YouTube's own pre-roll and mid-roll ads are never
// scheduled, and drops feed, search, sidebar, Shorts and masthead ads and the YouTube Premium
// pop-up and banners from the page data before YouTube draws them. It never touches the DOM and stores nothing.
// Its one message is a window.postMessage to this extension's content script in the same tab ("YouTube still refuses
// to play"), which the popup reads to offer "Pause on YouTube"; nothing leaves the browser.
// Ads a creator records into the video itself, and ads YouTube stitches into the video stream, cannot be removed this way.
import { isYoutubeApi, mightHaveAds, playbackBlocked, pruneAds } from "./lib/ytads";

const nativeParse = JSON.parse;
const nativeStringify = JSON.stringify;

let blocked = false;
/** Reports a change in "YouTube refuses to play" (top frame only), then prunes. Returns how many ad entries it removed. Never throws: on any error the page keeps its value. */
function clean(v: unknown): number {
  try {
    const b = playbackBlocked(v);
    if (b !== undefined && b !== blocked && window === top) {
      blocked = b;
      window.postMessage(b ? "clearslip:yt-blocked" : "clearslip:yt-ok", location.origin);
    }
    return pruneAds(v);
  } catch {
    return 0;
  }
}

// Proxies keep the wrapped functions looking native to the page.
JSON.parse = new Proxy(nativeParse, {
  apply(target, self, args: Parameters<typeof JSON.parse>) {
    const out: unknown = Reflect.apply(target, self, args);
    if (typeof args[0] === "string" && mightHaveAds(args[0])) clean(out);
    return out;
  },
});

Response.prototype.json = new Proxy(Response.prototype.json, {
  apply(target, self: Response, args: []) {
    const p = Reflect.apply(target, self, args) as Promise<unknown>;
    return isYoutubeApi(self.url) ? p.then((v) => (clean(v), v)) : p;
  },
});

// XMLHttpRequest on /youtubei/: responseType "json" gives an object, "" and "text" give the JSON as text,
// which is parsed, pruned and re-serialised once per response. Anything that does not parse is returned as is.
const pruned = new WeakSet<object>();
const texts = new WeakMap<XMLHttpRequest, [raw: string, out: string]>();
function prunedText(x: XMLHttpRequest, raw: string): string {
  if (x.readyState !== XMLHttpRequest.DONE || !isYoutubeApi(x.responseURL) || !mightHaveAds(raw)) return raw;
  const hit = texts.get(x);
  if (hit?.[0] === raw) return hit[1];
  let out = raw;
  try {
    const v: unknown = nativeParse(raw);
    if (clean(v) > 0) out = nativeStringify(v);
  } catch {
    /* not JSON: leave it */
  }
  texts.set(x, [raw, out]);
  return out;
}
function onXhr(x: XMLHttpRequest, v: unknown): unknown {
  if (typeof v === "string") return prunedText(x, v);
  if (typeof v === "object" && v !== null && !pruned.has(v) && x.responseType === "json" && isYoutubeApi(x.responseURL)) {
    pruned.add(v);
    clean(v);
  }
  return v;
}
for (const name of ["response", "responseText"]) {
  const d = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, name);
  if (!d?.get) continue;
  Object.defineProperty(XMLHttpRequest.prototype, name, {
    ...d,
    get: new Proxy(d.get, {
      apply: (target, self: XMLHttpRequest, args: []) => onXhr(self, Reflect.apply(target, self, args)),
    }),
  });
}

// The first page's data arrives as `var ytInitialPlayerResponse = {...}` (the video) and
// `var ytInitialData = {...}` (feed, sidebar, search). A global var assignment goes through these
// setters, so the ads are gone before YouTube reads them.
const INITIAL = ["ytInitialPlayerResponse", "ytInitialData"];
for (const name of INITIAL) {
  let held: unknown;
  Object.defineProperty(window, name, {
    configurable: true,
    get: () => held,
    set: (v: unknown) => {
      clean(v);
      held = v;
    },
  });
}
// If the page later redefines one of them with a value (which replaces the setter), prune that value first.
// ponytail: a page-defined getter or a delete-then-assign still bypasses this; trap those if YouTube starts doing it.
const guard: ProxyHandler<typeof Object.defineProperty> = {
  apply(target, self, args: [unknown, PropertyKey, unknown]) {
    const [o, key, desc] = args;
    if (o === window && typeof key === "string" && INITIAL.includes(key) && typeof desc === "object" && desc !== null && "value" in desc) clean(desc.value);
    return Reflect.apply(target, self, args);
  },
};
Object.defineProperty = new Proxy(Object.defineProperty, guard);
Reflect.defineProperty = new Proxy(Reflect.defineProperty, guard as unknown as ProxyHandler<typeof Reflect.defineProperty>);
