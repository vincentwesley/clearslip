// site/: what the Cloudflare Worker "clearslip-files" serves (wrangler.jsonc). An empty front page, and one folder with a
// long random name that holds the download. The folder comes from the one address in installer/setup/download.json; while
// that is empty (until the repo is private, see docs/PLAN.md) nothing is offered at all.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { credits, guide, installerFiles, zip } from "./package.mjs";

const { url } = JSON.parse(readFileSync("installer/setup/download.json", "utf8"));
rmSync("site", { recursive: true, force: true });
mkdirSync("site", { recursive: true });
writeFileSync("site/robots.txt", "User-agent: *\nDisallow: /\n");
writeFileSync("site/_headers", "/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Cache-Control: no-cache\n  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\n");

if (!url) {
  console.log("site/: no download address yet (installer/setup/download.json), so nothing is offered");
} else {
  const folder = /^https:\/\/clearslip-files\.[a-z0-9-]+\.workers\.dev\/([A-Za-z0-9_-]{24,})\/$/.exec(url)?.[1];
  if (!folder) throw new Error("installer/setup/download.json: the address must be https://clearslip-files.<account>.workers.dev/<at least 24 random characters>/");
  const { version, files } = installerFiles();
  const data = zip(files);
  // Everything needed to build the same Clearslip, as the lists' and (from 2.0) uBlock Origin's licences ask.
  const tracked = execFileSync("git", ["ls-files", "-z", "--", "src", "static", "lists", "vendor", "scripts", "installer", "tests", "*.json", "*.jsonc", "*.ts", "*.js", ".nvmrc", "LICENSE", "NOTICE.md", "THIRD_PARTY_NOTICES.md", "README.md", "docs/PRIVACY.md"], { encoding: "utf8", maxBuffer: 1e8 });
  const source = Object.fromEntries(tracked.split("\0").filter(Boolean).map((f) => [`clearslip-${version}/${f}`, readFileSync(f)]));
  const dir = `site/${folder}`;
  mkdirSync(dir);
  writeFileSync(`${dir}/index.html`, guide(true)); // the address itself: the one link Vin sends
  writeFileSync(`${dir}/Clearslip.zip`, data);
  writeFileSync(`${dir}/Clearslip-source.zip`, zip(source));
  writeFileSync(`${dir}/credits.txt`, credits());
  writeFileSync(`${dir}/latest.json`, `${JSON.stringify({ version, sha256: createHash("sha256").update(data).digest("hex") })}\n`);
  console.log(`site/: Clearslip ${version}, ${(data.length / 1e6).toFixed(1)} MB`);
}
