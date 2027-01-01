// Does dist/ already hold a build of the files in this folder? update.cmd asks before it spends a minute on building.
//   node scripts/is-current.mjs [strong]      exit code 0 = yes
import { existsSync, readFileSync } from "node:fs";
import { buildId, flagsOf } from "./build-id.mjs";

const built = existsSync("dist/build.json") ? JSON.parse(readFileSync("dist/build.json", "utf8")).build : undefined;
process.exitCode = built === buildId(flagsOf({ strong: process.argv[2] === "strong" })) ? 0 : 1;
