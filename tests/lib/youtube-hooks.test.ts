// Loads src/youtube.ts into the node test realm with a minimal window/XMLHttpRequest stand-in and checks the hooks look native.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const native = {
  parse: JSON.parse,
  toString: Function.prototype.toString,
  json: Response.prototype.json,
  text: Response.prototype.text,
  define: Object.defineProperty,
  reflectDefine: Reflect.defineProperty,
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
  vi.stubGlobal("location", { origin: "https://www.youtube.com" });
  vi.stubGlobal("postMessage", () => undefined);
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
  vi.unstubAllGlobals();
});

const hooked = (): [string, () => object, object][] => [
  ["JSON.parse", () => JSON.parse, native.parse],
  ["Function.prototype.toString", () => Function.prototype.toString, native.toString],
  ["Response.prototype.json", () => Response.prototype.json, native.json],
  ["Response.prototype.text", () => Response.prototype.text, native.text],
  ["Object.defineProperty", () => Object.defineProperty, native.define],
  ["Reflect.defineProperty", () => Reflect.defineProperty, native.reflectDefine],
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
