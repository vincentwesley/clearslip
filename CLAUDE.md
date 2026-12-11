# Clearslip

Manifest V3 ad and tracker blocker for Chrome. Network blocking from EasyList + EasyPrivacy compiled at build time into declarativeNetRequest rulesets by our own TypeScript compiler; popup shows what was blocked; per-site off switch. Plan: `docs/PLAN.md`. Compiler contract: `docs/COMPILER-SPEC.md`. Research and sources: `docs/RESEARCH.md`.

## Rules
- Read `docs/next-session.md` first; update it when state changes.
- Node 24, npm only, commit `package-lock.json`, install with `npm ci --ignore-scripts`. No install-time scripts.
- Checks that must stay green: `npm run check && npm run build`. E2E (`npm run test:e2e`) is headless, local only, never in CI.
- House rules from the root CLAUDE.md apply (MIT code, no secrets or personal data in tracked files, one git identity).
- The owner wants no involvement: decide and carry on. Nothing is pushed, made public or uploaded without the owner's OK.

## Hard constraints
- **Install and use.** No sign-in, no account, no setup screen, no required configuration: blocking is on the moment the extension is installed (owner, 2026-11-12). Any feature that would need an account or a server is out.
- **Zero network calls from the extension.** No remote code, no remote rules, no analytics. Lists are fetched only by `npm run lists:update` on the developer machine.
- **Permissions:** `declarativeNetRequest`, `declarativeNetRequestFeedback`, `storage`, `sidePanel`, `scripting` + `host_permissions: <all_urls>` (cosmetic CSS injection, milestone 2), `webRequest` (observe-only, lists blocked requests for the privacy receipt, milestone 3). The only content script (`src/content.ts`) sends a cosmetic request on load and a receipt reset on a back/forward-cache restore, and, in the top frame, listens for the same-window `clearslip:yt-blocked`/`clearslip:yt-ok` message that `src/youtube.ts` posts when YouTube still refuses playback and keeps it as a flag for the popup's YouTube notice (read-only: it never modifies the page); it never touches the DOM. The element picker (`src/picker.ts`, milestone 4) is injected with `scripting.executeScript` into the top frame only after the user clicks "Hide something on this page" and is the only code that modifies a page's DOM. Two other `scripting.executeScript` calls are read-only and never modify the page: the background counts each saved zap selector's matches (`querySelectorAll(...).length`) after DOMContentLoaded to skip over-broad ones (`skipBroadZaps`), and the popup on a YouTube host reads the content script's playback flag. The YouTube video-ad script (`src/youtube.ts`, owner 2026-11-21) is registered with `scripting.registerContentScripts` in the MAIN world on youtube.com (www, m, music) and youtube-nocookie.com only, all frames, excluded for YouTube hosts the user paused, and only deletes ad entries (video-ad schedule, ad renderers, Premium promos) from YouTube's page and player data; it never touches the DOM. Every permission has a Web Store justification line in README.
- **Licences:** code is MIT. `lists/` and generated `rulesets/` are EasyList data under CC BY-SA 3.0, credit "The EasyList authors (https://easylist.to/)". Never copy code or test fixtures from uBlock Origin, AdGuard or eyeo (GPL). `@ghostery/adblocker` (MPL-2.0) is a test-only devDependency and must never be imported from `src/`.
- **Skip-review friendly:** the set of ruleset files in the manifest is fixed. A list refresh may change only their contents.
- YouTube's own video ads are removed by `src/youtube.ts` (owner, 2026-11-21). Creator sponsor segments and server-stitched ads are out of scope (stated in README). Never copy uBO scriptlets for this.
- Real data only: the UI shows measured counts, never estimates.

## Progress notes (every session)

Before a session ends, update `docs/next-session.md`. Both of Vin's Claude accounts start from it, and his project tracker is synced from it each day. Keep a `## Status` section at the top of that file with these five lines, current and short:

- Status: one of Next, Planning, Building, In review, Shipped, Paused
- Updated: the date (YYYY-MM-DD)
- This session: what changed
- Next step: the single next thing to do
- Waiting on Vin: anything only Vin can do, or "nothing"

Commit it with the session's work. Skip this only when the session changed nothing.

## Done when

Live on the Chrome Web Store (or confirmed as a GitHub release if the Store upload is dropped) removing ad slots and clutter on common news sites, with a README and screenshots.

Once this is met, the project is finished: don't add features or polish, only fix real bugs.
