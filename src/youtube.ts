// Runs inside YouTube's own pages (MAIN world), registered by the service worker on youtube.com
// (www, m, music) and youtube-nocookie.com, in every frame, unless the user switched the site off. It removes the ad schedule from the
// player's data before the player reads it, so YouTube's own pre-roll and mid-roll ads are never
// scheduled, and drops feed, search, sidebar, Shorts and masthead ads and the YouTube Premium
// pop-up and banners from the page data before YouTube draws them. It never touches the DOM and stores nothing.
// Its one message is a window.postMessage to this extension's content script in the same tab ("YouTube still refuses
// to play"), which the popup reads to offer "Pause on YouTube"; nothing leaves the browser.
// Ads a creator records into the video itself, and ads YouTube stitches into the video stream, cannot be removed this way.
import { isYoutubeApi, isYoutubeDataApi, mightHaveAds, playbackBlocked, pruneAds } from "./lib/ytads";

// Ad data can also arrive in server-stitched (SSAP) form: ads inside the video stream, marked in a player
// response's debug info ("SSAP, AD"). Nothing in the data can remove those, so they are deliberately left alone.

const nativeParse = JSON.parse;
const nativeStringify = JSON.stringify;

// Native look. Every hook is a Proxy of the native function, so `.name`, `.length` and the property attributes are the
// native ones. Only Function.prototype.toString needs help (a Proxy prints "function () { [native code] }"):
// ONE Proxy replaces it, backed by this wrapper -> original map, and prints the original's own text. The Proxy is in
// the map too, so toString.toString() is "function toString() { [native code] }".
// A trap calls the native with Reflect.apply and never catches or constructs errors: whatever the native throws (or
// rejects with) reaches the page as the very same object.
const fake = new WeakMap<object, object | string>();
function hook<T extends object>(target: T, handler: ProxyHandler<T>): T {
  const p = new Proxy(target, handler);
  fake.set(p, target);
  return p;
}
Function.prototype.toString = hook(Function.prototype.toString, {
  apply(target, self: unknown, args: []) {
    const o = fake.get(self as object);
    return typeof o === "string" ? o : Reflect.apply(target, o ?? self, args);
  },
});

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
const pruned = new WeakSet<object>();
/** Prunes an object once, even if the page hands it out many times. */
function cleanOnce(v: unknown): void {
  if (typeof v !== "object" || v === null || pruned.has(v)) return;
  pruned.add(v);
  clean(v);
}
/** Parses, prunes and re-serialises JSON text only when something was removed; anything else is returned untouched. */
function pruneText(raw: string): string {
  if (!mightHaveAds(raw)) return raw;
  try {
    const v: unknown = nativeParse(raw);
    return clean(v) > 0 ? nativeStringify(v) : raw;
  } catch {
    return raw; // not JSON: leave it
  }
}
const urlOf = (r: Response): string | undefined => {
  try {
    return r.url;
  } catch {
    return undefined;
  }
};

JSON.parse = hook(nativeParse, {
  apply(target, self, args: Parameters<typeof JSON.parse>) {
    const out: unknown = Reflect.apply(target, self, args);
    if (typeof args[0] === "string" && mightHaveAds(args[0])) clean(out);
    return out;
  },
});

Response.prototype.json = hook(Response.prototype.json, {
  apply(target, self: Response, args: []) {
    const p = Reflect.apply(target, self, args) as Promise<unknown>;
    return isYoutubeApi(urlOf(self)) ? p.then((v) => (clean(v), v)) : p;
  },
});

// text() on the data endpoints: the body is pruned as text, so a later JSON.parse of it sees no ads.
Response.prototype.text = hook(Response.prototype.text, {
  apply(target, self: Response, args: []) {
    const p = Reflect.apply(target, self, args) as Promise<string>;
    return isYoutubeDataApi(urlOf(self)) ? p.then(pruneText) : p;
  },
});

// XMLHttpRequest on /youtubei/: responseType "json" gives an object, "" and "text" give the JSON as text,
// which is parsed, pruned and re-serialised once per response. Anything that does not parse is returned as is.
const texts = new WeakMap<XMLHttpRequest, [raw: string, out: string]>();
function prunedText(x: XMLHttpRequest, raw: string): string {
  if (x.readyState !== XMLHttpRequest.DONE || !isYoutubeApi(x.responseURL)) return raw;
  const hit = texts.get(x);
  if (hit?.[0] === raw) return hit[1];
  const out = pruneText(raw);
  texts.set(x, [raw, out]);
  return out;
}
function onXhr(x: XMLHttpRequest, v: unknown): unknown {
  try {
    if (typeof v === "string") return prunedText(x, v);
    if (x.responseType === "json" && isYoutubeApi(x.responseURL)) cleanOnce(v);
  } catch {
    /* fail open */
  }
  return v;
}
for (const name of ["response", "responseText"]) {
  const d = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, name);
  if (!d?.get) continue;
  Object.defineProperty(XMLHttpRequest.prototype, name, {
    ...d,
    get: hook(d.get, {
      apply: (target, self: XMLHttpRequest, args: []) => onXhr(self, Reflect.apply(target, self, args)),
    }),
  });
}

// The first page's data arrives as `var ytInitialPlayerResponse = {...}` (the video) and
// `var ytInitialData = {...}` (feed, sidebar, search). A global var assignment goes through these
// setters, so the ads are gone before YouTube reads them.
// The accessor functions are method-style (named "get ytInitialData" / "set ytInitialData", like a native accessor)
// and their toString text is the native accessor form. No native window property of this name exists to copy, so
// this is the closest indistinguishable text; the arrow-function source is never exposed.
const INITIAL = ["ytInitialPlayerResponse", "ytInitialData"];
for (const name of INITIAL) {
  let held: unknown;
  const o = {
    get [name]() {
      return held;
    },
    set [name](v: unknown) {
      clean(v);
      held = v;
    },
  };
  const d = Object.getOwnPropertyDescriptor(o, name);
  if (!d?.get || !d.set) continue;
  fake.set(d.get, `function get ${name}() { [native code] }`);
  fake.set(d.set, `function set ${name}() { [native code] }`);
  Object.defineProperty(window, name, { configurable: true, get: d.get, set: d.set });
}
// If the page later redefines one of them (which replaces our setter), prune the new value first: a value is pruned
// now, a getter is wrapped so what it returns is pruned once.
// ponytail: `delete window.ytInitialData` then a plain assignment still bypasses this (JS cannot observe a delete on
// window, and making our accessor non-configurable would make the page's own defineProperty throw); fail open.
const guard: ProxyHandler<typeof Object.defineProperty> = {
  apply(target, self, args: [unknown, PropertyKey, PropertyDescriptor]) {
    let next = args;
    try {
      const [o, key, desc] = args;
      if (o === window && typeof key === "string" && INITIAL.includes(key) && typeof desc === "object" && desc !== null) {
        if ("value" in desc) clean(desc.value);
        else if (typeof desc.get === "function") {
          next = [o, key, { ...desc, get: hook(desc.get, { apply: (t, s, a: []) => {
            const v: unknown = Reflect.apply(t, s, a);
            cleanOnce(v);
            return v;
          } }) }];
        }
      }
    } catch {
      next = args;
    }
    return Reflect.apply(target, self, next);
  },
};
Object.defineProperty = hook(Object.defineProperty, guard);
Reflect.defineProperty = hook(Reflect.defineProperty, guard as unknown as ProxyHandler<typeof Reflect.defineProperty>);
