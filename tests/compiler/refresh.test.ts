// The pull request with newer rules (scripts/refresh.ts, scripts/offer-refresh.sh).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe as group, expect, it } from "vitest";
import { dated, describe, nextVersion, reason } from "../../scripts/refresh.ts";
import { ruleChanges } from "../../scripts/ubo-lib.ts";

const part = (on: string, ...rules: string[]) => [`! An extract made by Clearslip on ${on} from x:`, ...rules.flatMap((r, i) => [`! filters/quick-fixes.txt:${i + 1}`, `www.youtube.com##+js(${r})`])].join("\n");
const today = new Date("2027-01-10T00:00:00Z");
const A = part("2027-01-01", "a", "b");
const B = part("2027-01-05", "a", "b", "c");
const now = (...rules: string[]) => part("2027-01-10", ...rules);

group("when there is a new version", () => {
  it("when a YouTube rule came or went, not when lines moved", () => {
    expect(reason({ built: A, newest: now("b", "a"), today })).toBeUndefined();
    expect(reason({ built: A, newest: now("a", "b", "c"), today })).toBe("youtube");
    expect(reason({ built: B, newest: now("a", "b"), today })).toBe("youtube");
  });
  it("or when the lists are more than two weeks old", () => {
    expect(reason({ built: part("2026-12-28", "a"), newest: now("a"), today })).toBeUndefined();
    expect(reason({ built: part("2026-12-26", "a"), newest: now("a"), today })).toBe("age");
  });
  it("what is on offer is not offered again, but something newer is", () => {
    expect(reason({ built: A, waiting: B, newest: now("a", "b", "c"), today })).toBeUndefined();
    expect(reason({ built: A, waiting: B, newest: now("a", "b", "d"), today })).toBe("youtube");
    expect(reason({ built: part("2026-12-01", "a"), waiting: part("2027-01-02", "a"), newest: now("a"), today })).toBeUndefined(); // newer lists only
  });
  it("an offer that was merged, or is older than main, stops nothing", () => {
    expect(reason({ built: B, waiting: B, newest: now("a", "b", "c"), today })).toBeUndefined();
    expect(reason({ built: B, waiting: B, newest: now("a", "b", "d"), today })).toBe("youtube");
    expect(reason({ built: part("2026-12-20", "a"), waiting: part("2026-12-20", "a"), newest: now("a"), today })).toBe("age");
    expect(reason({ built: B, waiting: part("2027-01-03", "a", "d"), newest: now("a", "d"), today })).toBe("youtube");
  });
});

it("finds rules with a date in them, and none among today's", () => {
  expect(dated("||youtube.com/x?t=1800000000$xhr")).toBe(true);
  expect(dated("www.youtube.com##+js(set, a, 2027-03-01)")).toBe(true);
  expect(dated("www.youtube.com##+js(rpnt, script, x, (()=>{if(Date.now()>5)return})())")).toBe(true);
  expect(dated("/videoplayback?expire=17$xhr,domain=www.youtube.com")).toBe(false); // left out of every build
  expect(fs.readFileSync("vendor/ubo/youtube.txt", "utf8").split("\n").filter((l) => !l.startsWith("!") && dated(l))).toEqual([]);
});

it("writes the version, the changelog and a text Vin can act on", () => {
  expect(nextVersion("2.5.9")).toBe("2.5.10");
  const r = describe({ version: "2.5.1", date: "2027-01-10", listsOf: "2027-01-09T23:00:00+00:00", ...ruleChanges(A, `${B}\n||youtube.com/a?1800000000`) });
  expect(r.title).toBe("Clearslip 2.5.1: new YouTube rules");
  expect(r.changelog).toMatch(/^## 2\.5\.1 — 2027-01-10 .+\n- YouTube: uBlock Origin's newest YouTube rules \(2 in, 0 out\)\. All other lists too, as of 9 January 2027\.\n$/);
  expect(r.body).toContain("+ www.youtube.com##+js(c)");
  expect(r.body).toContain("**Look at this first:** 1 new rule may hold a date");
  const quiet = describe({ version: "2.5.1", date: "2027-01-10", listsOf: "2027-01-09T23:00:00+00:00", added: [], removed: [] });
  expect(quiet.title).toBe("Clearslip 2.5.1: newer lists");
  expect(quiet.body).not.toMatch(/Look at this first|diff/);
});

group.skipIf(process.platform === "win32")("offering it", () => {
  let tmp: string;
  const sh = (cwd: string, cmd: string, more: Record<string, string> = {}) => {
    const r = spawnSync("bash", ["-c", cmd], { cwd, encoding: "utf8", env: { ...process.env, PATH: `${tmp}/bin:${process.env.PATH}`, GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "o/r", GIT_CONFIG_GLOBAL: "/dev/null", ...more } });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const script = path.resolve("scripts/offer-refresh.sh");
  /** A change to these files, as the first job hands it over. */
  const change = (files: string[], text: string) => {
    for (const f of files) sh(`${tmp}/work`, `mkdir -p "$(dirname ${f})" && echo "${text}" > ${f}`);
    sh(`${tmp}/work`, `git add -A && git diff --cached --binary > ${tmp}/from/change.patch && git reset -q --hard && echo "Clearslip ${text}" > ${tmp}/from/title.txt && echo body > ${tmp}/from/body.md`);
  };
  const offer = (more: Record<string, string> = {}) => {
    const r = sh(`${tmp}/work`, `${script} ${tmp}/from`, more);
    sh(`${tmp}/work`, "git checkout -qf main");
    return r;
  };
  const asked = () => (fs.existsSync(`${tmp}/gh.log`) ? fs.readFileSync(`${tmp}/gh.log`, "utf8") : "");

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "clearslip-offer-"));
    fs.mkdirSync(`${tmp}/bin`);
    fs.mkdirSync(`${tmp}/from`);
    // Plays GitHub's own tool: writes down what it was asked, knows whether a pull request is open, and can refuse to open one.
    fs.writeFileSync(`${tmp}/bin/gh`, `#!/bin/bash\necho "$1 $2 $(echo "$*" | grep -o 'Clearslip [0-9.]*' | head -1)" >> ${tmp}/gh.log\n[ "$1 $2" = "pr list" ] && echo "$OPEN_PR"\n[ "$1 $2" = "pr create" ] && [ -n "$REFUSE" ] && exit 1\nexit 0\n`, { mode: 0o755 });
    sh(tmp, `git init -q --bare -b main hub && git clone -q hub work 2>/dev/null; cd work && git config user.name t && git config user.email t@example.com && git checkout -q -b main 2>/dev/null; mkdir -p lists && echo a > lists/easylist.txt && git add -A && git commit -qm first && git push -q origin main`);
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("one branch, one commit by vincentwesley on top of main, one pull request", () => {
    change(["lists/easylist.txt", "vendor/ubo/lists/new.txt", "CHANGELOG.md"], "2.5.1");
    expect(offer()).toMatchObject({ code: 0 });
    change(["lists/easylist.txt"], "2.5.2");
    expect(offer({ OPEN_PR: "7" })).toMatchObject({ code: 0 });
    expect(sh(`${tmp}/hub`, "git log --format='%an %ae %s' main..rules/newest").out.trim()).toBe("vincentwesley 221810966+vincentwesley@users.noreply.github.com Clearslip 2.5.2");
    expect(sh(`${tmp}/hub`, "git branch --format='%(refname:short)'").out.trim().split("\n")).toEqual(["main", "rules/newest"]);
    expect(asked().trim().split("\n").map((l) => l.trim())).toEqual(["pr list", "pr create Clearslip 2.5.1", "pr list", "pr edit Clearslip 2.5.2"]);
  });

  it("opens an issue with the link when GitHub doesn't let it open a pull request", () => {
    change(["lists/easylist.txt"], "2.5.1");
    expect(offer({ REFUSE: "1" })).toMatchObject({ code: 0 });
    expect(asked()).toContain("issue create Clearslip 2.5.1");
    expect(fs.readFileSync(`${tmp}/from/issue.md`, "utf8")).toContain("https://github.com/o/r/compare/main...rules/newest?expand=1");
  });

  it("refuses a change to anything that isn't a list", () => {
    change(["lists/easylist.txt", "src/background.ts"], "2.5.1");
    const r = offer();
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/background.ts");
    expect(asked()).toBe("");
    expect(sh(`${tmp}/hub`, "git branch --format='%(refname:short)'").out.trim()).toBe("main");
  });
});
