// Set by scripts/build.mjs: true only in e2e builds (npm run build:e2e), where the popup honours ?url= and ?tabId=.
declare const __E2E__: boolean;
/** Id of this build (scripts/build-id.mjs), also written to dist/build.json. */
declare const __BUILD__: string;
/** src/youtube.ts only: ask YouTube for a refused video again (scripts/build.mjs builds it with and without). */
declare const __ASK__: boolean;
/** True only in builds made with --strong: Strong mode and its "debugger" permission (src/strong.ts). */
declare const __STRONG__: boolean;
