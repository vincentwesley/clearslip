import { describe, expect, it } from "vitest";
import { decide, newMemory, type Reading } from "../../src/lib/safetynet";

const plain = (o: Partial<Reading> = {}): Reading => ({ now: 0, ad: false, stitched: false, src: "blob:video", duration: 300, length: 300, adEnd: 0, ...o });
/** Plays a list of readings, 250 ms apart, and returns the actions. */
const play = (rs: Partial<Reading>[], m = newMemory()) => rs.map((r, i) => decide(plain({ now: i * 250, ...r }), m));
const times = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);

describe("the safety net", () => {
  it("never touches an hour of normal videos, long, short, live or half loaded", () => {
    for (const r of [{}, { duration: 20, length: 20 }, { duration: 20, length: NaN }, { duration: Infinity, length: 0 }, { duration: NaN, src: "" }, { duration: 7200, length: 7200 }])
      for (const a of play(times(14400, r))) expect(a).toEqual({ hold: false, jump: "none", stuck: false });
  });
  it("jumps to the end of an ad with its own file, at once", () => {
    expect(play([{ ad: true, src: "blob:ad", duration: 30 }])[0]).toEqual({ hold: true, jump: "file", stuck: false });
  });
  it("tries again at most five times, half a second apart, then says it is stuck", () => {
    const got = play(times(40, { ad: true, src: "blob:ad", duration: 30 }));
    expect(got.map((a) => a.jump).slice(0, 5)).toEqual(["file", "none", "file", "none", "file"]);
    expect(got.filter((a) => a.jump === "file")).toHaveLength(5);
    expect(got.every((a) => a.hold)).toBe(true);
    expect(got.findIndex((a) => a.stuck)).toBe(16); // 4 seconds
  });
  it("starts afresh for the next ad of a pair", () => {
    const m = newMemory();
    play(times(20, { ad: true, src: "blob:ad", duration: 30 }), m);
    expect(decide(plain({ now: 9e3, ad: true, src: "blob:ad2", duration: 15 }), m).jump).toBe("file");
  });
  it("never jumps in the person's own video when YouTube's ad mark stays on too long", () => {
    const m = newMemory();
    play(times(8, {}), m); // two seconds of it, then the mark comes on over the same file
    expect(decide(plain({ now: 1e4, ad: true }), m)).toEqual({ hold: true, jump: "none", stuck: false });
    expect(play([{ ad: true, duration: 20, length: 20.6 }])[0].jump).toBe("none"); // not seen before: known by its length
    expect(play([{ ad: true, duration: 20, length: NaN }])[0].jump).toBe("none"); // length unknown: leave it
    expect(play([{ ad: true, duration: 3600, length: 60 }])[0].jump).toBe("none"); // no ad is an hour long
  });
  it("still jumps when the ad's file was there a moment before its mark", () => {
    const got = play([{ src: "blob:ad", duration: 30 }, { src: "blob:ad", duration: 30 }, { ad: true, src: "blob:ad", duration: 30 }]);
    expect(got[2].jump).toBe("file");
  });
  it("jumps past an ad in a live stream", () => {
    expect(play([{ ad: true, src: "blob:ad", duration: 15, length: 0 }])[0].jump).toBe("file");
  });
  it("passes a stitched ad through the player, never by the file, which is the whole video", () => {
    expect(play([{ stitched: true, adEnd: 31 }])[0]).toEqual({ hold: true, jump: "stitched", stuck: false });
    expect(play([{ ad: true, stitched: true, adEnd: 0, src: "blob:x", duration: 200 }])[0].jump).toBe("none");
  });
  it("lets go when the ad is over", () => {
    const got = play([{ ad: true, src: "blob:ad", duration: 30 }, {}]);
    expect(got[1]).toEqual({ hold: false, jump: "none", stuck: false });
  });
});
