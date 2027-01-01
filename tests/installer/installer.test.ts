// Runs the real installer/setup/clearslip.ps1 against a small stand-in Clearslip and a download server on this PC.
// On Windows it uses Windows PowerShell 5.1 (what people have) and the .cmd files; elsewhere PowerShell 7 if it is there.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { zip } from "../../scripts/package.mjs";

const win = process.platform === "win32";
const shell = win ? "powershell.exe" : "pwsh";
// As the .cmd files do: a PowerShell 7 around the tests would hand 5.1 its own module folders.
const env = { ...process.env };
if (win) for (const k of Object.keys(env)) if (k.toLowerCase() === "psmodulepath") delete env[k];
const have = spawnSync(shell, ["-NoProfile", "-Command", "exit 0"], { timeout: 60000, env }).status === 0;
const FOLDER = "abcdefghijklmnopqrstuvwxyz";
const TASK = `Clearslip test ${process.pid}`;

let tmp: string;
let root: string; // where Clearslip gets installed
let n = 0;
let server: http.Server;
let base: string;
let served: Record<string, Buffer | string> = {};
let asked: string[] = [];
let sent = 0; // bytes of a download that never ends

/** The files of a small Clearslip of this version. */
const extension = (version: string, more: Record<string, string> = {}): Record<string, string> => ({
  "manifest.json": JSON.stringify({ name: "Clearslip", version }),
  "build.json": JSON.stringify({ version, build: createHash("sha256").update(version).digest("hex").slice(0, 12) }),
  "background.js": `// ${version}`,
  "rulesets/compact.json": "[1]",
  ...more,
});
/** An unzipped download in a folder with a space in its name. */
function unzipped(version: string, url = "", more: Record<string, string> = {}): string {
  const dir = path.join(tmp, `down loads ${++n}`, "Clearslip");
  fs.cpSync("installer", dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "setup/download.json"), JSON.stringify({ url }));
  for (const [f, text] of Object.entries(extension(version, more))) {
    fs.mkdirSync(path.dirname(path.join(dir, "extension", f)), { recursive: true });
    fs.writeFileSync(path.join(dir, "extension", f), text);
  }
  return dir;
}
/** Puts a version on the server. `tweak` spoils it. */
function publish(version: string, tweak: { sha?: string; inside?: string; extra?: Record<string, string> } = {}): void {
  const files: Record<string, Buffer> = {};
  for (const [f, t] of Object.entries(extension(tweak.inside ?? version))) files[`Clearslip/extension/${f}`] = Buffer.from(t);
  for (const f of ["Update Clearslip.cmd", "Uninstall Clearslip.cmd", "setup/clearslip.ps1"]) files[`Clearslip/${f}`] = fs.readFileSync(`installer/${f}`);
  files["Clearslip/setup/download.json"] = Buffer.from(JSON.stringify({ url: `${base}${FOLDER}/` }));
  for (const [f, t] of Object.entries(tweak.extra ?? {})) files[f] = Buffer.from(t);
  const data = zip(files);
  served = {
    [`/${FOLDER}/latest.json`]: JSON.stringify({ version, sha256: tweak.sha ?? createHash("sha256").update(data).digest("hex") }),
    [`/${FOLDER}/Clearslip.zip`]: data,
  };
}
// Not spawnSync: the download server lives in this same process.
function run(from: string, action: string, input?: string): Promise<{ code: number | null; out: string }> {
  const args = ["-NoLogo", "-NoProfile", ...(win ? ["-ExecutionPolicy", "Bypass"] : []), "-File", path.join(from, "setup/clearslip.ps1"), action, "-Root", root, "-TaskName", TASK, ...(input === undefined ? ["-Yes"] : [])];
  return new Promise((done) => {
    const p = spawn(shell, args, { env });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ code, out }));
    p.stdin.end(input ?? "");
  });
}
const installed = (f: string) => fs.readFileSync(path.join(root, "extension", f), "utf8");
const version = () => JSON.parse(installed("manifest.json")).version as string;
const url = () => `${base}${FOLDER}/`;

describe.skipIf(!have)("installer", { timeout: 120_000 }, () => {
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-installer-"));
    server = http.createServer((req, res) => {
      asked.push(`${req.method} ${req.url} cookie=${req.headers.cookie ?? ""} referer=${req.headers.referer ?? ""}`);
      const body = served[req.url ?? ""];
      if (body === "endless") {
        const more = () => void (sent += 1e6, res.write(Buffer.alloc(1e6), () => (res.destroyed ? undefined : setImmediate(more))));
        res.writeHead(200);
        return more();
      }
      if (typeof body === "string" && body.startsWith("http")) return void res.writeHead(302, { location: body }).end();
      res.writeHead(body === undefined ? 404 : 200).end(body);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  });
  afterAll(() => {
    server?.close();
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });
  beforeEach(() => {
    root = path.join(tmp, `Local App Data ${++n}`, "Clearslip");
    served = {};
    asked = [];
  });

  it("shows the notice first, and installs nothing on a no", async () => {
    const r = await run(unzipped("1.5.0"), "install", "n\n\n");
    expect(r.out).toContain("terms of service do not allow");
    expect(r.out).toContain("Nothing was installed.");
    expect(r.code).toBe(0);
    expect(fs.existsSync(root)).toBe(false);
  });

  it("installs, and a second install over it leaves exactly the new files and Chrome's own", async () => {
    let r = await run(unzipped("1.5.0", "", { "old-only.js": "x", "rulesets/gone.json": "[]" }), "install");
    expect(r.out).toContain("Load unpacked");
    expect(r.out).toContain(path.join(root, "extension"));
    expect(r.code).toBe(0);
    expect(version()).toBe("1.5.0");
    expect(fs.readdirSync(root).sort()).toEqual(["Uninstall Clearslip.cmd", "Update Clearslip.cmd", "clearslip-folder.txt", "extension", "setup"]);

    fs.mkdirSync(path.join(root, "extension/_metadata/x"), { recursive: true });
    fs.writeFileSync(path.join(root, "extension/_metadata/x/rules"), "chrome");
    r = await run(unzipped("1.5.1"), "install");
    expect(r.out).toContain("nothing to do in Chrome");
    expect(version()).toBe("1.5.1");
    expect(installed("_metadata/x/rules")).toBe("chrome");
    expect(fs.existsSync(path.join(root, "extension/old-only.js"))).toBe(false);
    expect(fs.existsSync(path.join(root, "extension/rulesets/gone.json"))).toBe(false);
  });

  it("says what to do when it is started from inside the zip, with files missing", async () => {
    const from = unzipped("1.5.0");
    fs.rmSync(path.join(from, "extension/background.js"));
    const r = await run(from, "install");
    expect(r.code).toBe(1);
    expect(r.out).toContain("Extract All");
    expect(fs.existsSync(root)).toBe(false);
  });

  it("without a download address, Update says to ask Vin and asks nobody else", async () => {
    await run(unzipped("1.5.0"), "install");
    const r = await run(root, "update");
    expect(r.out).toContain("ask Vin");
    expect(r.code).toBe(0);
    expect(asked).toEqual([]);
  });

  it("updates to a newer version with no question, and sends nothing but the two requests", async () => {
    await run(unzipped("1.5.0", url()), "install");
    publish("1.5.1");
    const r = await run(root, "update");
    expect(r.out).toContain("Updated Clearslip from 1.5.0 to 1.5.1");
    expect(version()).toBe("1.5.1");
    expect(asked).toEqual(["latest.json", "Clearslip.zip"].map((f) => `GET /${FOLDER}/${f} cookie= referer=`));
    expect(fs.existsSync(path.join(root, "download"))).toBe(false);
    asked = [];
    expect((await run(root, "update")).out).toContain("You have the newest Clearslip (1.5.1)");
    expect(asked).toHaveLength(1);
  });

  it("never goes back to an older version by itself", async () => {
    await run(unzipped("1.5.2", url()), "install");
    publish("1.5.1");
    expect((await run(root, "update")).out).toContain("newest Clearslip (1.5.2)");
    expect(version()).toBe("1.5.2");
    const r = await run(unzipped("1.5.1"), "install", "y\nn\n\n"); // by hand it asks
    expect(r.out).toContain("Kept Clearslip 1.5.2");
    expect(version()).toBe("1.5.2");
  });

  it("throws away a download that is damaged, mislabelled or tries to write elsewhere, and keeps the version that works", async () => {
    await run(unzipped("1.5.0", url()), "install");
    const bad: [string, () => void, RegExp][] = [
      ["another sha", () => publish("1.5.1", { sha: "0".repeat(64) }), /incomplete or changed/],
      ["another version inside", () => publish("1.5.1", { inside: "1.4.9" }), /not the version it should be/],
      ["a way out of the folder", () => publish("1.5.1", { extra: { "../../../escaped.txt": "x" } }), /not a Clearslip zip/],
      ["a web page instead", () => (served = { [`/${FOLDER}/latest.json`]: "<html>sign in</html>" }), /did not work/],
      ["nonsense values", () => (served = { [`/${FOLDER}/latest.json`]: '{"version":"9.9.9; rm","sha256":"x"}' }), /did not answer as expected/],
      ["nothing there", () => (served = {}), /could not be reached/],
      ["an answer that sends you elsewhere", () => (served[`/${FOLDER}/latest.json`] = `${base}elsewhere/latest.json`), /did not answer as expected/],
      ["a list of versions that never ends", () => (served = { [`/${FOLDER}/latest.json`]: "endless" }), /larger than/],
      ["a zip that never ends", () => (publish("1.5.1"), (served[`/${FOLDER}/Clearslip.zip`] = "endless")), /larger than/],
    ];
    for (const [what, spoil, says] of bad) {
      spoil();
      const r = await run(root, "update");
      expect(r.code, what).toBe(1);
      expect(r.out, what).toMatch(says);
      expect(version(), what).toBe("1.5.0");
      expect(installed("background.js"), what).toBe("// 1.5.0");
    }
    expect(asked.some((a) => a.includes("elsewhere"))).toBe(false);
    expect(sent).toBeLessThan(60e6);
    const strays = fs.readdirSync(tmp, { recursive: true }).filter((f) => String(f).includes("escaped"));
    expect(strays).toEqual([]);
  });

  it("two at the same time take turns", async () => {
    await run(unzipped("1.5.0", url()), "install");
    publish("1.5.1");
    const both = await Promise.all([run(root, "update"), run(root, "daily"), run(root, "update")]);
    expect(both.map((r) => r.code), both.map((r) => r.out).join("\n")).toEqual([0, 0, 0]);
    expect(asked.filter((a) => a.includes("Clearslip.zip"))).toHaveLength(1);
    expect(version()).toBe("1.5.1");
  });

  it("the daily check is silent and leaves one line about how it went", async () => {
    await run(unzipped("1.5.0", url()), "install");
    publish("1.5.1");
    let r = await run(root, "daily");
    expect(r.out.trim()).toBe("");
    expect(version()).toBe("1.5.1");
    expect(fs.readFileSync(path.join(root, "last-check.txt"), "utf8")).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d {2}Updated Clearslip from 1\.5\.0 to 1\.5\.1/);
    served = {};
    r = await run(root, "daily");
    expect(r.code).toBe(1);
    expect(r.out.trim()).toBe("");
  });

  it("only takes an encrypted address, and an update never empties the one it has", async () => {
    for (const u of ["http://example.com/abc/", "https://example.com/abc", "https://example.com/a b/", "file:///tmp/", "https://user@example.com/abc/"]) {
      root = path.join(tmp, `Local App Data ${++n}`, "Clearslip");
      await run(unzipped("1.5.0", u), "install");
      expect((await run(root, "update")).out, u).toContain("ask Vin");
    }
    root = path.join(tmp, `Local App Data ${++n}`, "Clearslip");
    await run(unzipped("1.5.0", url()), "install");
    await run(unzipped("1.5.1", ""), "install");
    expect(JSON.parse(fs.readFileSync(path.join(root, "setup/download.json"), "utf8")).url).toBe(url());
  });

  it("uninstall removes its own folder, and leaves any other folder alone", async () => {
    await run(unzipped("1.5.0"), "install");
    const r = await run(root, "uninstall");
    expect(r.out).toContain("Clearslip is gone from this PC.");
    expect(fs.existsSync(root)).toBe(false);

    const from = unzipped("1.5.0");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, "holiday.jpg"), "photo");
    const over = await run(from, "install"); // and never installs into it, or uninstall would later delete it
    expect(over.code).toBe(1);
    expect(over.out).toContain("already something else");
    const other = await run(from, "uninstall");
    expect(other.code).toBe(1);
    expect(other.out).toContain("left alone");
    expect(fs.readdirSync(root)).toEqual(["holiday.jpg"]);
  });

  it("uninstall stops at a link to another folder, whose files would go too", async () => {
    await run(unzipped("1.5.0"), "install");
    const outside = path.join(tmp, "photos");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "one.jpg"), "x");
    fs.symlinkSync(outside, path.join(root, "extension", "link"), "junction");
    const r = await run(root, "uninstall");
    expect(r.code).toBe(1);
    expect(r.out).toContain("leads to another folder");
    expect(fs.existsSync(path.join(outside, "one.jpg"))).toBe(true);
    expect(version()).toBe("1.5.0");
  });

  it.runIf(win)("Windows: the daily task is made for this user, runs the update, and goes with uninstall", async () => {
    await run(unzipped("1.5.0", url()), "install");
    const ask = (q: string) => spawnSync(shell, ["-NoProfile", "-Command", q], { encoding: "utf8", env }).stdout.trim();
    const task = `Get-ScheduledTask -TaskName '${TASK}' -ErrorAction SilentlyContinue`;
    expect(ask(`(${task}).Actions[0].Arguments`)).toContain(`${path.join(root, "setup\\clearslip.ps1")}" daily`);
    expect(ask(`(${task}).Principal.RunLevel`)).toBe("Limited");
    await run(root, "uninstall");
    expect(ask(`@(${task}).Count`)).toBe("0");
  });

  it.runIf(win)("Windows: the three files work when double-clicked, also the one that deletes its own folder", async () => {
    const cmd = (file: string) => spawnSync("cmd.exe", ["/d", "/s", "/c", `""${file}" -Yes -Root "${root}" -TaskName "${TASK}""`], { encoding: "utf8", windowsVerbatimArguments: true, cwd: path.dirname(file) });
    let r = cmd(path.join(unzipped("1.5.0"), "Install Clearslip.cmd"));
    expect(r.stdout + r.stderr).toContain("Load unpacked");
    r = cmd(path.join(root, "Update Clearslip.cmd"));
    expect(r.stdout + r.stderr).toContain("You have Clearslip 1.5.0");
    expect(r.stderr).toBe("");
    r = cmd(path.join(root, "Uninstall Clearslip.cmd"));
    expect(r.stdout + r.stderr).toContain("Clearslip is gone from this PC.");
    expect(r.stderr).toBe("");
    expect(fs.existsSync(root)).toBe(false);
  });
});
