// Runs inside YouTube's own pages (MAIN world), registered by the service worker on youtube.com
// (www, m, music) and youtube-nocookie.com, in every frame, unless the user switched the site off. It removes the ad schedule from the
// player's data before the player reads it, so YouTube's own pre-roll and mid-roll ads are never
// scheduled, and drops feed, search, sidebar, Shorts and masthead ads and the YouTube Premium
// pop-up and banners from the page data before YouTube draws them. It never touches the DOM and stores nothing.
// It leaves nothing in the page to look for: no global, no message, no name (tests/e2e/unseen.spec.ts). The popup reads how
// YouTube is doing from YouTube's own player (lib/ytstatus.ts). Accounts with YouTube Premium see no ads, so once the page
// shows the Premium logo every hook hands YouTube its own data untouched.
// Ads a creator records into the video itself, and ads YouTube stitches into the video stream, cannot be removed this way.
//
// Personal build, and only while "Ask YouTube again" is on (__ASK__; youtube-once.js is the same script without it): when YouTube refuses a video anyway ("Something went wrong", error 282054944), the script asks
// YouTube for the same video again in a playback context that carries no ads (`lib/ytplay.ts`), by editing the
// player request as YouTube serialises it, and reloads the video. See docs/YOUTUBE.md.
import { isPremium, isYoutubeApi, isYoutubeDataApi, mightBePremium, mightHaveAds, pruneAds } from "./lib/ytads";
import { PlaybackFix, isPlayerRequest, playability, videoIdOf } from "./lib/ytplay";

// Ad data can also arrive in server-stitched (SSAP) form: ads inside the video stream, marked in a player
// response's debug info ("SSAP, AD"). Nothing in the data can remove those, so they are deliberately left alone.

const nativeParse = JSON.parse;
const nativeStringify = JSON.stringify;
const nativeToString = Function.prototype.toString;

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

/** The signed-in account has YouTube Premium (its logo is on the page): leave everything alone from here on. */
let premium = false;

const fix = new PlaybackFix();
// The page reads one response many ways (text, then JSON.parse; the player keeps the object and may change its status
// later), so act on a response only when its state changed, and count at most one refusal per player request sent.
const seen = new WeakMap<object, string>();
const sent = new Map<string, number>(); // video id -> player requests serialised for it (0: the page's own first data)
const counted = new Map<string, number>(); // video id -> the request number whose refusal was already counted

/** Start position to reload at: the response's own start, else the page's `t=` parameter, else 0. */
function startOf(v: unknown): number {
  try {
    const s = (v as { playerConfig?: { playbackStartConfig?: { startSeconds?: unknown } } } | null)?.playerConfig?.playbackStartConfig?.startSeconds;
    if (typeof s === "number" && s >= 0) return s;
    const t = Number.parseInt(new URLSearchParams(location.search).get("t") ?? "", 10);
    return Number.isFinite(t) && t > 0 ? t : 0;
  } catch {
    return 0;
  }
}

interface Player { loadVideoById?: (id: string, start?: number) => void; getPlayerResponse?: () => unknown }
const playerEl = (): Player | null => document.getElementById("movie_player") as Player | null;

/** Loads the video again once the player exists (it may not yet, on the first page load). Gives up after ~10 s. */
function reload(id: string, start: number): void {
  let n = 0;
  const t = setInterval(() => {
    try {
      if (premium) return clearInterval(t); // YouTube names the account's plan after the first player response
      const p = playerEl();
      if (typeof p?.loadVideoById === "function") {
        clearInterval(t);
        p.loadVideoById(id, start);
      } else if (++n > 40) clearInterval(t);
    } catch {
      clearInterval(t);
    }
  }, 250);
}

/** Watch, embed and live pages: the only pages where a refused video is reloaded (never Shorts, feeds or Music). */
const onPlayerPage = (): boolean => location.pathname === "/watch" || /^\/(?:embed|live)\//.test(location.pathname);
/** The video id the page is showing, for a refusal that does not name it. */
function pageVideoId(): string | undefined {
  const v = new URLSearchParams(location.search).get("v");
  if (v) return v;
  return /^\/(?:embed|live)\/([\w-]{6,})/.exec(location.pathname)?.[1];
}
// Safety stop: at most this many reloads per video per page, even if YouTube keeps alternating between playing and
// refusing (which resets the variant count), so a page can never reload in a loop.
const MAX_RELOADS = 6;
const reloads = new Map<string, number>();

/** Acts on a player response: a refusal switches variant and reloads, a playing video keeps the variant. Never throws. */
function onResponse(v: unknown): void {
  try {
    if (typeof v !== "object" || v === null) return;
    const state = playability(v);
    if (state === undefined || seen.get(v) === state) return;
    seen.set(v, state);
    const id = videoIdOf(v) ?? pageVideoId();
    if (state === "ok") {
      if (id) fix.played(id);
    } else if (__ASK__ && state === "refused" && id && onPlayerPage()) {
      const n = sent.get(id) ?? 0;
      if (counted.get(id) === n) return; // the same refusal, read again
      counted.set(id, n);
      const r = (reloads.get(id) ?? 0) + 1;
      reloads.set(id, r);
      if (r <= MAX_RELOADS && fix.refused(id)) reload(id, startOf(v));
    }
  } catch {
    /* fail open */
  }
}

/** Acts on a player response, then prunes. Returns how many ad entries it removed. Never throws: on any error the page keeps its value. */
function clean(v: unknown): number {
  try {
    premium = isPremium(v) ?? premium;
    if (premium) return 0;
    onResponse(v);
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
/** Player responses (and objects holding one) always carry this key; a refusal may carry no ad key at all. */
const PLAYABILITY = '"playabilityStatus"';
const mightMatter = (text: string): boolean => !premium && (mightHaveAds(text) || text.includes(PLAYABILITY) || mightBePremium(text));

/** Parses, prunes and re-serialises JSON text only when something was removed; anything else is returned untouched. */
function pruneText(raw: string): string {
  if (!mightMatter(raw)) return raw;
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
    if (typeof args[0] === "string" && mightMatter(args[0])) clean(out);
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

// ---- Keeping videos playing (personal build, docs/YOUTUBE.md) ----

// The player request: once a refusal switched on a variant, YouTube's own JSON.stringify of a /youtubei/v1/player
// request body returns the edited body (a copy is edited; the page's object is left as it was).
if (__ASK__) JSON.stringify = hook(nativeStringify, {
  apply(target, self, args: Parameters<typeof JSON.stringify>) {
    try {
      const req = args[0];
      if (!premium && isPlayerRequest(req)) {
        sent.set(req.videoId, (sent.get(req.videoId) ?? 0) + 1);
        if (fix.current) {
          const copy: unknown = nativeParse(Reflect.apply(target, self, [req]) as string);
          if (fix.edit(copy)) return Reflect.apply(target, self, [copy, ...args.slice(1)]);
        }
      }
    } catch {
      /* fail open: serialise what the page gave */
    }
    return Reflect.apply(target, self, args);
  },
});

// The player's own check: when it decides something is abnormal it runs a callback (its source names
// "onAbnormalityDetected") that marks the video unplayable. Such a callback, handed to a promise, is swapped for a
// no-op. Sources are read with the native toString and remembered per function, so the check stays cheap.
const ABNORMAL = "onAbnormalityDetected";
const verdict = new WeakMap<object, boolean>();
const noop = (): void => undefined;
function abnormal(f: unknown): boolean {
  if (typeof f !== "function") return false;
  let v = verdict.get(f);
  if (v === undefined) {
    try {
      v = (Reflect.apply(nativeToString, f, []) as string).includes(ABNORMAL);
    } catch {
      v = false;
    }
    verdict.set(f, v);
  }
  return v;
}
if (__ASK__) Promise.prototype.then = hook(Promise.prototype.then, {
  apply(target, self, args: unknown[]) {
    if (!premium && abnormal(args[0])) args = [noop, ...args.slice(1)];
    return Reflect.apply(target, self, args);
  },
});

// A fixed 17-second wait YouTube can put before playback for some viewers: a timer of exactly 17000 ms whose
// callback is a bound (native-looking) function runs after 17 ms instead. Every other timer is untouched.
const PENALTY_MS = 17000;
const nativeSetTimeout = setTimeout;
globalThis.setTimeout = hook(nativeSetTimeout, {
  apply(target, self, args: unknown[]) {
    try {
      if (!premium && args[1] === PENALTY_MS && typeof args[0] === "function" && (Reflect.apply(nativeToString, args[0], []) as string).includes("[native code]")) {
        args = [args[0], 17, ...args.slice(2)];
      }
    } catch {
      /* fail open */
    }
    return Reflect.apply(target, self, args);
  },
}) as typeof setTimeout;

// The player can also mark a video unplayable on its own, after the data arrived. Once a second, on watch and embed
// pages, the player's current response is checked the same way as data arriving from YouTube.
if (__ASK__) setInterval(() => {
  try {
    if (!premium && onPlayerPage()) onResponse(playerEl()?.getPlayerResponse?.());
  } catch {
    /* fail open */
  }
}, 1000);
