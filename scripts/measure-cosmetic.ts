// Measures style-recalc cost of injecting rulesets/cosmetic-generic.css on a 5,000-element page (needs `npm run build`). Headless Chromium.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const css = readFileSync("dist/rulesets/cosmetic-generic.css", "utf8");
const html = `<!doctype html><body>${Array.from({ length: 1000 }, (_, i) =>
  `<div class="card c${i % 50} ad-wrap" id="i${i}"><p class="t">x</p><span class="s sponsor">y</span><a href="/a${i}" class="l">z</a><img alt="" src="data:," class="im"></div>`).join("")}</body>`;
const browser = await chromium.launch();
const runs: { base: number; withCss: number; baseCdp: number; cssCdp: number }[] = [];
for (let n = 0; n < 7; n++) {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.setContent(html);
  const recalc = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "RecalcStyleDuration")!.value * 1000;
  const time = () => page.evaluate(() => { const t = performance.now(); void document.body.offsetHeight; return performance.now() - t; });
  const r0 = await recalc();
  const base = await page.evaluate(() => { const s = document.createElement("style"); s.textContent = ".zz{}"; document.head.append(s); const t = performance.now(); void document.body.offsetHeight; return performance.now() - t; }); // baseline: a trivial sheet, so both sides pay one full recalc
  const r1 = await recalc();
  await page.evaluate((c) => { const s = document.createElement("style"); s.textContent = c; document.head.append(s); }, css);
  const withCss = await time();
  const r2 = await recalc();
  runs.push({ base, withCss, baseCdp: r1 - r0, cssCdp: r2 - r1 });
  await page.close();
}
await browser.close();
const med = (k: keyof (typeof runs)[0]) => runs.map((r) => r[k]).sort((a, b) => a - b)[3].toFixed(1);
console.log(`elements 5000, css ${(css.length / 1024).toFixed(0)} KiB; median of 7: forced style+layout ${med("base")} ms without, ${med("withCss")} ms with; CDP RecalcStyleDuration delta ${med("baseCdp")} ms without, ${med("cssCdp")} ms with`);
