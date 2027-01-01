// Clearslip.zip: what a person downloads. Everything sits in one folder "Clearslip" with three files to double-click.
// The same sources always give the same zip (fixed dates, sorted names), so its SHA-256 can be checked by anyone.
import { zipSync } from "fflate";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildId } from "./build-id.mjs";

const MTIME = new Date(2026, 0, 1);
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const text = (p) => readFileSync(p, "utf8").replaceAll("\r\n", "\n");
/** Windows tools read these: CRLF, and plain ASCII because PowerShell 5.1 and cmd.exe guess the encoding of anything else. */
const windows = (s, name) => {
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/.test(s)) throw new Error(`${name} must be plain ASCII`);
  return Buffer.from(s.replaceAll("\n", "\r\n"));
};
const plain = (s) => s.replaceAll("—", "-").replaceAll("–", "-").replaceAll("’", "'").replaceAll("“", '"').replaceAll("”", '"').replaceAll("…", "...");

/** One zip from a map of name -> bytes. */
export const zip = (files) =>
  Buffer.from(zipSync(Object.fromEntries(Object.keys(files).sort().map((n) => [n, [files[n], { mtime: MTIME }]])), { level: 9 }));

/** The guide for friends. Its download button belongs on the download page only: whoever reads it in the zip has the file already. */
export const guide = (withDownload) => {
  const page = text("installer/Guide.html");
  const cut = page.replace(/<!-- download -->[^]*?<!-- \/download -->\n/, "");
  if (cut === page) throw new Error("installer/Guide.html: the download button is not where it should be");
  return withDownload ? page : cut;
};

/** The files of Clearslip.zip. Needs a normal build in dist/ (never the test build, which has test-only popup hooks). */
export function installerFiles() {
  const built = existsSync("dist/build.json") ? JSON.parse(text("dist/build.json")) : undefined;
  if (built?.build !== buildId()) throw new Error("dist/ is not a build of these files: run npm run build first");
  const files = {};
  // Chrome keeps its own files in dist/_metadata once it has loaded the folder; those are not Clearslip's.
  for (const p of walk("dist").filter((f) => !f.startsWith("dist/_metadata/"))) files[`Clearslip/extension/${p.slice(5)}`] = readFileSync(p);
  for (const p of walk("installer")) files[`Clearslip/${p.slice(10)}`] = windows(p.endsWith("/Guide.html") ? guide(false) : text(p), p);
  files["Clearslip/PRIVACY.txt"] = windows(plain(text("docs/PRIVACY.md")), "docs/PRIVACY.md");
  files["Clearslip/LICENSES.txt"] = windows(plain(credits()), "credits");
  return { version: built.version, files };
}

export const credits = () => [text("NOTICE.md"), text("LICENSE"), text("THIRD_PARTY_NOTICES.md"), text("lists/LICENSE"), text("vendor/ubo/LICENSE")].join("\n\n----------------------------------------\n\n");

if (process.argv[1]?.endsWith("package.mjs")) {
  const { version, files } = installerFiles();
  const data = zip(files);
  writeFileSync(join(process.cwd(), "Clearslip.zip"), data);
  console.log(`Clearslip.zip ${version}: ${Object.keys(files).length} files, ${(data.length / 1e6).toFixed(1)} MB`);
}
