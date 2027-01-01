// Gets newer filter rules ready as the next version of Clearslip. `.github/workflows/newest-rules.yml` runs it every six hours and
// puts the result in one pull request; nothing reaches a browser before Vin merges that (docs/RELEASING.md).
//
//   node scripts/refresh.ts look <uBlock> <uAssets> [<youtube.txt of the pull request that is waiting>]
//       is there a reason? Prints it, and writes `reason=` for GitHub. It only reads, and needs no `npm ci`.
//   node scripts/refresh.ts make <uBlock> <uAssets> <easylist>
//       all lists, the version and the changelog, and the pull request's title and text in .cache/refresh/
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { leftOut } from "./ubo-lists.ts";
import { ruleChanges, youtubeExtract } from "./ubo-lib.ts";

/** Without a change for YouTube, the lists are still brought up to date this often: new ad hosts appear every day. */
export const MAX_AGE_DAYS = 14;

export type Reason = "youtube" | "age" | undefined;

/** The day a YouTube part was taken from uBlock Origin's lists, which its second line says. */
const madeOn = (extract: string): number => Date.parse(/made by Clearslip on (\d{4}-\d\d-\d\d)/.exec(extract)?.[1] ?? "1970-01-01");

/**
 * Why there should be a new version now. `built` is the YouTube part on main and `waiting` the one on offer. What counts is the newer
 * of the two: the same thing is never offered twice, and an old offer that was merged long ago stops nothing.
 */
export function reason(now: { built: string; newest: string; today: Date; waiting?: string }): Reason {
  const last = now.waiting !== undefined && madeOn(now.waiting) >= madeOn(now.built) ? now.waiting : now.built;
  const { added, removed } = ruleChanges(last, now.newest);
  if (added.length + removed.length) return "youtube";
  return now.today.getTime() - madeOn(last) > MAX_AGE_DAYS * 86_400_000 ? "age" : undefined;
}

/**
 * A rule that speaks of a date or a time: true today, wrong later, while a copy of Clearslip may go without an update for weeks.
 * Those on `expire=` are left out of every build; any other kind needs a person to look first.
 */
export const dated = (rule: string): boolean => leftOut(rule) !== "dated" && /(?:^|\D)(?:1[6-9]\d{8}(?:\d{3})?|20[2-4]\d[-/](?:0\d|1[0-2])[-/]\d\d)(?:\D|$)|\bexpire=|\bDate\.(?:now|parse)\b|new Date\b/.test(rule);

export const nextVersion = (v: string): string => v.replace(/\d+$/, (n) => String(Number(n) + 1));

const day = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const times = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Changelog entry, title and text for a version that only brings newer rules. */
export function describe(o: { version: string; date: string; listsOf: string; added: string[]; removed: string[] }): { changelog: string; title: string; body: string } {
  const n = o.added.length + o.removed.length;
  const what = n ? `uBlock Origin's newest YouTube rules (${o.added.length} in, ${o.removed.length} out)` : "newer ad and tracker lists";
  const look = o.added.filter(dated);
  const cut = (l: string) => (l.length > 300 ? `${l.slice(0, 300)} ...` : l).replaceAll("```", "'''");
  return {
    changelog: `## ${o.version} — ${o.date} (private build, not on the Chrome Web Store)\n- ${n ? `YouTube: ${what}. All other lists too, as` : "Newer lists, as"} of ${day(o.listsOf)}.\n`,
    title: n ? `Clearslip ${o.version}: new YouTube rules` : `Clearslip ${o.version}: newer lists`,
    body: `${n ? "Before: Clearslip has YouTube rules that uBlock Origin has changed since." : `Before: Clearslip's lists are more than ${MAX_AGE_DAYS} days old.`}

After: ${what}, and every other list as of ${day(o.listsOf)}. Only list files, the version and the changelog change, no code of Clearslip's own.

**To get it:** press "Merge pull request". Your PC has it within a day, or at once with a double-click on \`update.cmd\`. Your settings stay.
**To go back:** press "Revert" on this page after merging, and merge that. If YouTube acts up meanwhile: side panel > YouTube > "Clearslip's own script".
${look.length ? `\n**Look at this first:** ${times(look.length, "new rule")} may hold a date, which goes wrong in a copy that isn't updated:\n\`\`\`\n${look.map(cut).join("\n")}\n\`\`\`\n` : ""}
Checked before this was opened: types, lint, unit tests, ruleset limits and a whole build. Not checked: a browser, and real YouTube.
${n ? `\n<details><summary>The YouTube rules that changed</summary>\n\n\`\`\`diff\n${[...o.added.map((l) => `+ ${cut(l)}`), ...o.removed.map((l) => `- ${cut(l)}`)].join("\n")}\n\`\`\`\n</details>\n` : ""}
Opened by \`.github/workflows/newest-rules.yml\`. It keeps this one pull request up to date, so there is never more than one.
`,
  };
}

const read = (f: string): string => readFileSync(f, "utf8");
const bump = (file: string, version: string, times = 1): void => {
  let left = times;
  writeFileSync(file, read(file).replace(/("version": ")[^"]+"/g, (all, key: string) => (left-- > 0 ? `${key}${version}"` : all)));
};

function look(uAssets: string, waiting?: string): void {
  const newest = youtubeExtract(uAssets).join("\n");
  const why = reason({ built: read("vendor/ubo/youtube.txt"), newest, today: new Date(), waiting: waiting && existsSync(waiting) ? read(waiting) : undefined });
  console.log(why === "youtube" ? "uBlock Origin has changed its YouTube rules" : why === "age" ? `the lists are more than ${MAX_AGE_DAYS} days old` : "nothing new");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `reason=${why ?? ""}\n`);
}

function make(uBlock: string, uAssets: string, easylist: string): void {
  const before = read("vendor/ubo/youtube.txt");
  for (const args of [["scripts/ubo-update.ts", uBlock, uAssets], ["scripts/lists-update.ts", easylist]]) {
    if (spawnSync(process.execPath, args, { stdio: "inherit" }).status !== 0) throw new Error(`${args[0]} failed`);
  }
  const version = nextVersion((JSON.parse(read("static/manifest.json")) as { version: string }).version);
  const { lists } = JSON.parse(read("vendor/ubo/SOURCES.json")) as { lists: { date: string } };
  const text = describe({ version, date: new Date().toISOString().slice(0, 10), listsOf: lists.date, ...ruleChanges(before, read("vendor/ubo/youtube.txt")) });
  bump("static/manifest.json", version);
  bump("package.json", version);
  bump("package-lock.json", version, 2); // the project itself stands in it twice, at the top
  writeFileSync("CHANGELOG.md", read("CHANGELOG.md").replace(/^## /m, `${text.changelog}\n## `));
  mkdirSync(".cache/refresh", { recursive: true });
  writeFileSync(".cache/refresh/title.txt", text.title);
  writeFileSync(".cache/refresh/body.md", text.body);
  console.log(text.title);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, uBlock, uAssets, last] = process.argv.slice(2);
  if (what === "look" && uAssets) look(uAssets, last);
  else if (what === "make" && last) make(uBlock, uAssets, last);
  else throw new Error("usage: node scripts/refresh.ts look <uBlock> <uAssets> [<waiting youtube.txt>]  |  make <uBlock> <uAssets> <easylist>");
}
