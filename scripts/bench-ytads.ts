// Microbenchmark for the YouTube prefilter and pruner on a ~2 MB synthetic ytInitialData (no network).
// Run: node scripts/bench-ytads.ts. Numbers are recorded in docs/COMPILER-SPEC.md (YouTube).
import { mightHaveAds, pruneAds } from "../src/lib/ytads.ts";

const tile = (i: number) => ({
  richItemRenderer: {
    content: {
      videoRenderer: {
        videoId: `v${i}`,
        title: { runs: [{ text: `Add to queue video ${i}` }] },
        thumbnail: { thumbnails: [{ url: "https://i.ytimg.com/vi/x/hqdefault.jpg", width: 480, height: 360 }] },
        navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: `/watch?v=${i}` } } },
        trackingParams: `CAAQ${i.toString(36).repeat(8)}`,
      },
    },
  },
});
const clean = JSON.stringify({ contents: Array.from({ length: 5800 }, (_, i) => tile(i)) });
const withAd = clean.replace('{"richItemRenderer"', '{"richItemRenderer":{"content":{"adSlotRenderer":{}}}},{"richItemRenderer"');
const lateAd = clean.slice(0, -2) + ',{"adSlotRenderer":{}}]}';

const ms = (f: () => unknown, n = 50): string => {
  for (let i = 0; i < 10; i++) f();
  const t = performance.now();
  for (let i = 0; i < n; i++) f();
  return ((performance.now() - t) / n).toFixed(3);
};
console.log(`payload ${(clean.length / 1e6).toFixed(2)} MB`);
console.log(`mightHaveAds, no ads (full scan): ${ms(() => mightHaveAds(clean))} ms`);
console.log(`mightHaveAds, ad near the start:  ${ms(() => mightHaveAds(withAd))} ms`);
console.log(`mightHaveAds, ad at the end:      ${ms(() => mightHaveAds(lateAd))} ms`);
console.log(`JSON.parse (for scale):           ${ms(() => JSON.parse(clean), 20)} ms`);
const copies = Array.from({ length: 30 }, () => JSON.parse(clean) as unknown);
console.log(`pruneAds (full walk, no ads):     ${ms(() => pruneAds(copies.pop()), 20)} ms`);
