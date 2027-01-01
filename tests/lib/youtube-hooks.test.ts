// Loads src/youtube.ts into the node test realm with a minimal window/XMLHttpRequest stand-in and checks the hooks look native.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const posted = vi.fn();
const player = { loadVideoById: vi.fn(), getPlayerResponse: () => undefined };
const native = {
  parse: JSON.parse,
  toString: Function.prototype.toString,
  json: Response.prototype.json,
  text: Response.prototype.text,
  define: Object.defineProperty,
  reflectDefine: Reflect.defineProperty,
  stringify: JSON.stringify,
  then: Promise.prototype.then,
  setTimeout: globalThis.setTimeout,
};
const nativeText = (f: object) => Reflect.apply(native.toString, f, []) as string;
const PLAYER = JSON.stringify({ videoDetails: { videoId: "x" }, adPlacements: [{}] });

class FakeXhr {
  static DONE = 4;
  readyState = 4;
  responseURL = "https://www.youtube.com/youtubei/v1/player";
  responseType = "";
  get response(): unknown {
    return PLAYER;
  }
  get responseText(): string {
    return PLAYER;
  }
}
const xhrGetters = ["response", "responseText"].map((n) => Object.getOwnPropertyDescriptor(FakeXhr.prototype, n)?.get as () => unknown);

beforeAll(async () => {
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("top", globalThis);
  vi.stubGlobal("location", { origin: "https://www.youtube.com", pathname: "/watch", search: "?v=abc" });
  vi.stubGlobal("document", { getElementById: (id: string) => (id === "movie_player" ? player : null) });
  vi.stubGlobal("postMessage", posted);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  await import("../../src/youtube");
});
afterAll(() => {
  JSON.parse = native.parse;
  Function.prototype.toString = native.toString;
  Response.prototype.json = native.json;
  Response.prototype.text = native.text;
  Object.defineProperty = native.define;
  Reflect.defineProperty = native.reflectDefine;
  JSON.stringify = native.stringify;
  Promise.prototype.then = native.then;
  globalThis.setTimeout = native.setTimeout;
  vi.unstubAllGlobals();
});

const hooked = (): [string, () => object, object][] => [
  ["JSON.parse", () => JSON.parse, native.parse],
  ["Function.prototype.toString", () => Function.prototype.toString, native.toString],
  ["Response.prototype.json", () => Response.prototype.json, native.json],
  ["Response.prototype.text", () => Response.prototype.text, native.text],
  ["Object.defineProperty", () => Object.defineProperty, native.define],
  ["Reflect.defineProperty", () => Reflect.defineProperty, native.reflectDefine],
  ["JSON.stringify", () => JSON.stringify, native.stringify],
  ["Promise.prototype.then", () => Promise.prototype.then, native.then],
  ["setTimeout", () => globalThis.setTimeout, native.setTimeout],
  ["XHR response getter", () => Object.getOwnPropertyDescriptor(FakeXhr.prototype, "response")?.get as object, xhrGetters[0]],
  ["XHR responseText getter", () => Object.getOwnPropertyDescriptor(FakeXhr.prototype, "responseText")?.get as object, xhrGetters[1]],
];

describe("hooks look native", () => {
  it.each(hooked())("%s keeps name, length and native toString", (_n, get, original) => {
    const f = get() as (...a: unknown[]) => unknown;
    expect(f).not.toBe(original);
    expect(f.name).toBe((original as { name: string }).name);
    expect(f.length).toBe((original as { length: number }).length);
    expect(Function.prototype.toString.call(f)).toBe(nativeText(original));
    expect(String(f)).toBe(nativeText(original));
  });
  it("JSON.parse reads exactly like the native one", () => {
    expect(JSON.parse.toString()).toBe("function parse() { [native code] }");
  });
  it("the window accessors show native accessor text, not source", () => {
    for (const n of ["ytInitialData", "ytInitialPlayerResponse"]) {
      const d = Object.getOwnPropertyDescriptor(window, n);
      expect(String(d?.get)).toBe(`function get ${n}() { [native code] }`);
      expect(String(d?.set)).toBe(`function set ${n}() { [native code] }`);
      expect(d?.get?.name).toBe(`get ${n}`);
    }
  });
  it("accessors prune what is assigned", () => {
    (window as unknown as Record<string, unknown>).ytInitialData = native.parse(PLAYER);
    expect((window as unknown as { ytInitialData: object }).ytInitialData).toEqual({ videoDetails: { videoId: "x" } });
  });
});

describe("behaviour", () => {
  it("rethrows the very same error object from the native", () => {
    let e1: unknown;
    let e2: unknown;
    try {
      native.parse("{");
    } catch (e) {
      e1 = e;
    }
    try {
      JSON.parse("{");
    } catch (e) {
      e2 = e;
    }
    expect(e2).toBeInstanceOf(SyntaxError);
    expect((e2 as Error).message).toBe((e1 as Error).message);
    const bad = Object.defineProperty;
    expect(() => bad(1 as unknown as object, "a", {})).toThrow(TypeError);
  });
  it("text() prunes the data endpoints only", async () => {
    const mk = (url: string) => {
      const r = new Response(PLAYER);
      Object.defineProperty(r, "url", { value: url });
      return r;
    };
    const out = await mk("https://www.youtube.com/youtubei/v1/player").text();
    expect(JSON.parse(out)).toEqual({ videoDetails: { videoId: "x" } });
    expect(await mk("https://www.youtube.com/youtubei/v1/log_event").text()).toBe(PLAYER);
    const clean = JSON.stringify({ a: 1, adSlotsNot: 2 });
    const r = new Response(clean);
    Object.defineProperty(r, "url", { value: "https://www.youtube.com/youtubei/v1/next" });
    expect(await r.text()).toBe(clean); // nothing removed: original text untouched
  });
  it("XHR text responses are pruned", () => {
    const x = new FakeXhr();
    expect(JSON.parse(x.responseText as string)).toEqual({ videoDetails: { videoId: "x" } });
  });
  it("a page-defined getter on a guarded name returns pruned data", () => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "ytInitialData", { configurable: true, get: () => native.parse(PLAYER) });
    expect(w.ytInitialData).toEqual({ videoDetails: { videoId: "x" } });
    delete w.ytInitialData;
  });
});

describe("keeping videos playing", () => {
  const request = () => ({ videoId: "abc", context: { client: { clientName: "WEB" } }, playbackContext: { contentPlaybackContext: {} } });
  const REFUSAL = native.stringify({
    playabilityStatus: { status: "UNPLAYABLE", errorScreen: { playerErrorMessageRenderer: { subreason: { runs: [{ navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: "https://support.google.com/youtube/answer/3037019" } } } }] } } } },
    videoDetails: { videoId: "abc" },
  });

  it("leaves player requests alone until YouTube refuses, then asks for an ad-free playback", () => {
    expect(JSON.parse(JSON.stringify(request()))).toEqual(request());
    JSON.parse(REFUSAL); // refusal for the page's first data
    JSON.parse(REFUSAL); // read again: not a second refusal
    const page = request();
    const body = JSON.parse(JSON.stringify(page)) as ReturnType<typeof request> & { context: { client: { clientScreen?: string } } };
    expect(body.context.client.clientScreen).toBe("CHANNEL");
    expect((page.context.client as { clientScreen?: string }).clientScreen).toBeUndefined(); // the page's object is untouched
    expect(JSON.stringify({ a: 1 })).toBe('{"a":1}');
    expect(JSON.stringify(request(), null, 2)).toContain('\n  "videoId"'); // other arguments still apply
  });
  it("a refusal for the edited request moves on to the next variant", () => {
    JSON.parse(REFUSAL);
    const body = JSON.parse(JSON.stringify(request())) as { params?: string; context: { client: { clientScreen?: string } } };
    expect(body.context.client.clientScreen).toBeUndefined();
    expect(typeof body.params).toBe("string");
  });
  it("swaps the player's abnormality callback for a no-op and leaves others", async () => {
    let hit = 0;
    const cb = function () {
      hit += "onAbnormalityDetected".length > 0 ? 1 : 0; // the player's callback names this
    };
    await Promise.resolve().then(cb);
    expect(hit).toBe(0);
    await Promise.resolve().then(() => hit++);
    expect(hit).toBe(1);
  });
  it("shortens only the 17-second penalty timer", async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve.bind(null), 17000); // bound: native-looking, the penalty's shape
    });
    let plain = false;
    const t = setTimeout(() => (plain = true), 17000);
    await new Promise<void>((resolve) => {
      native.setTimeout(resolve, 100);
    });
    clearTimeout(t);
    expect(plain).toBe(false);
  }, 3000);
});

describe("reload safety", () => {
  const forId = (id: string, status: "OK" | "refused") =>
    native.stringify(
      status === "OK"
        ? { playabilityStatus: { status: "OK" }, videoDetails: { videoId: id } }
        : { playabilityStatus: { status: "UNPLAYABLE", errorScreen: { runs: ["https://support.google.com/youtube/answer/3037019"] } }, videoDetails: { videoId: id } },
    );
  const req = (id: string) => ({ videoId: id, context: { client: { clientName: "WEB" } }, playbackContext: { contentPlaybackContext: {} } });

  it("reloads a refused video at the same spot, and never more than six times per video", async () => {
    player.loadVideoById.mockClear();
    for (let i = 0; i < 12; i++) {
      JSON.parse(forId("loop", "refused"));
      JSON.stringify(req("loop")); // the reload's request
      JSON.parse(forId("loop", "OK")); // plays, which resets the variant count
      JSON.stringify(req("loop"));
    }
    await new Promise<void>((resolve) => {
      native.setTimeout(resolve, 600);
    });
    const calls = player.loadVideoById.mock.calls.filter(([id]) => id === "loop");
    expect(calls).toHaveLength(6);
    expect(calls[0]).toEqual(["loop", 0]);
  });
});

// Last on purpose: once the page shows the Premium logo, the script leaves this page alone for good.
describe("YouTube Premium", () => {
  it("hands YouTube its own data untouched from then on", () => {
    const topbar = { desktopTopbarRenderer: { logo: { topbarLogoRenderer: { iconImage: { iconType: "YOUTUBE_PREMIUM_LOGO" } } } } };
    expect(JSON.parse(PLAYER)).not.toHaveProperty("adPlacements");
    expect(JSON.parse(JSON.stringify({ topbar, adSlots: [1] }))).toEqual({ topbar, adSlots: [1] });
    expect(JSON.parse(PLAYER)).toHaveProperty("adPlacements");
  });
  it("has never posted a message the page could hear", () => {
    expect(posted).not.toHaveBeenCalled();
  });
});
