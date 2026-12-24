# Clearslip

Manifest V3 ad and tracker blocker for Chrome, **for Vin and his friends only, never for money**: installed from `Clearslip.zip` (`npm run zip`, [docs/INSTALLER.md](docs/INSTALLER.md)) or built with `update.cmd` and loaded unpacked. It is coming off the Chrome Web Store (owner, 2026-12-11) and must never be published to any store, because its YouTube part gets past YouTube's ad-blocker checks (against YouTube's terms; see `docs/YOUTUBE.md`). Network blocking from EasyList + EasyPrivacy compiled at build time into declarativeNetRequest rulesets by our own TypeScript compiler; popup shows what was blocked; per-site off switch. Plan: `docs/PLAN.md`. Compiler contract: `docs/COMPILER-SPEC.md`. Research and sources: `docs/RESEARCH.md`.

## Rules
- Read `docs/next-session.md` first; update it when state changes.
- Node 24, npm only, commit `package-lock.json`, install with `npm ci --ignore-scripts`. No install-time scripts.
- Checks that must stay green: `npm run check && npm run build`. E2E (`npm run test:e2e`) is headless, local only, never in CI.
- House rules from the root CLAUDE.md apply (MIT code, no secrets or personal data in tracked files, one git identity).
- The owner wants no involvement: decide and carry on. Nothing is pushed, made public or uploaded without the owner's OK.

## Hard constraints
- **Install and use.** No sign-in, no account, no setup screen, no required configuration: blocking is on the moment the extension is installed (owner, 2026-11-12). Any feature that would need an account or a server is out.
- **Network: downloads only, and nothing about the person** (owner, 2026-12-24, replaces "zero network calls"). No history, addresses, identifiers, counts or cookies ever leave the PC. Today the extension itself makes no request; the Windows updater (`installer/setup/clearslip.ps1`) fetches `latest.json` and `Clearslip.zip` from the one address in `installer/setup/download.json`. From 2.1 the extension may fetch signed YouTube fix packs, and from 2.3 list updates, from that same address only, with a switch to turn it off. `docs/PRIVACY.md` changes in the same pull request as any new request.
- **The download address is unlisted.** Its long random folder name goes into the repo only once the repo is private. While `download.json` is empty, no copy updates itself and `npm run site` offers nothing.
- **Saved data is a contract.** `off`, `zaps` and `youtube` in `chrome.storage.local` are never renamed, dropped or reshaped without a migration. Chrome ties them to the folder the extension was loaded from, so `dist/` and the installed folder never move, and no `key` is added to the manifest: a new id would start with empty storage. The id is the same on every start and different on every PC, so it is also nothing a site could look for.
- **Nothing a page can find.** No global, message, element, name or file address of Clearslip's in a page (`tests/e2e/unseen.spec.ts`). The YouTube scripts and the surrogates end in `//# sourceURL=<anonymous>` so error stacks don't show the extension's address.
- **YouTube Premium accounts are left alone** (`isPremium`), and Clearslip never gives anyone Premium features, gets past a paywall, sign-in or age check, or downloads videos.
- **Permissions:** `declarativeNetRequest`, `declarativeNetRequestFeedback`, `storage`, `sidePanel`, `scripting` + `host_permissions: <all_urls>` (cosmetic CSS injection, milestone 2), `webRequest` (observe-only, lists blocked requests for the privacy receipt, milestone 3). The only content script (`src/content.ts`) sends a cosmetic request on load and a receipt reset on a back/forward-cache restore; it never touches the DOM. The element picker (`src/picker.ts`, milestone 4) is injected with `scripting.executeScript` into the top frame only after the user clicks "Hide something on this page" and, with uBlock Origin's YouTube part (`dist/ubo/dom.js`, which edits one of YouTube's inline scripts), is the only code that modifies a page's DOM. Two other `scripting.executeScript` calls are read-only and never modify the page: the background counts each saved zap selector's matches (`querySelectorAll(...).length`) after DOMContentLoaded to skip over-broad ones (`skipBroadZaps`), and the popup on a YouTube host reads the player's own status in the page (`src/lib/ytstatus.ts`, read-only). The chosen YouTube script (`src/youtube.ts`, or `dist/ubo/page.js` + `dom.js`) is registered with `scripting.registerContentScripts` (MAIN world; `dom.js` in the isolated one) on youtube.com (www, m, music) and youtube-nocookie.com only, all frames, excluded for YouTube hosts the user paused, and only deletes ad entries (video-ad schedule, ad renderers, Premium promos) from YouTube's page and player data, plus asking again after a refusal when that switch is on. The procedural matcher (`src/procedural.ts`, built as the classic script `procedural.js`) is injected with `scripting.executeScript` into the isolated world of a frame only when that frame's host has `#?#` list rules (`rulesets/cosmetic-procedural.json`, bundled data, not a DNR ruleset); it reads element text locally, sends nothing, and modifies only `style.display` (`none !important`) of matched elements. Paused sites get nothing. Every permission has a Web Store justification line in README.
- **Licences:** code is MIT. `lists/` and generated `rulesets/` are EasyList data under CC BY-SA 3.0, credit "The EasyList authors (https://easylist.to/)". **GPL (owner, 2026-12-24):** uBlock Origin's YouTube rules and scriptlets (GPL-3.0) are built in since 2.0, only as unchanged files (and one marked extract of unchanged lines) from a pinned commit in `vendor/ubo/`, brought in with `npm run ubo:update` and never edited by hand (a test checks), with their notices and credit to Raymond Hill and the uBlock Origin contributors. Never paste GPL code into `src/`, which stays MIT; a build that includes the folder is GPL-3.0 as a whole and its source zip goes out with it. Nothing from AdGuard or eyeo. `@ghostery/adblocker` (MPL-2.0) is a test-only devDependency and must never be imported from `src/`.
- **Ruleset file set:** the set of ruleset files in the manifest is fixed (`npm run check` enforces it). A list refresh may change only their contents.
- YouTube's ads are removed by one of two scripts, never both (`docs/YOUTUBE.md`): uBlock Origin's rules from `vendor/ubo/` (the default) or `src/youtube.ts` (owner, 2026-11-21). With "Ask again" on (the default), when YouTube refuses a video ("Something went wrong", error 282054944) it is reloaded asking for a playback without ads (`src/lib/ytplay.ts`, owner 2026-12-11). Creator sponsor segments and server-stitched ads are out of scope (stated in README). Ideas and YouTube's own API values seen in public filter lists may be reimplemented in our own MIT code, noted in `docs/YOUTUBE.md`.
- Real data only: the UI shows measured counts, never estimates.

## Progress notes (every session)

Before a session ends, update `docs/next-session.md`. Both of Vin's Claude accounts start from it, and his project tracker is synced from it each day. Keep a `## Status` section at the top of that file with these five lines, current and short:

- Status: one of Next, Planning, Building, In review, Shipped, Paused
- Updated: the date (YYYY-MM-DD)
- This session: what changed
- Next step: the single next thing to do
- Waiting on Vin: anything only Vin can do, or "nothing"

At the end of every session, before reporting, update this project's row in its source tab of Vin's Projects (Focus Projects, Autopilot Projects or IRL & Robotics): status, next step, open PRs and progress toward Done when. Never edit the Now or Shipped & Upkeep tabs.

Commit it with the session's work. Skip this only when the session changed nothing.

## Done when

Clearslip installs from a zip on a PC with no developer tools, updates itself, plays YouTube without ads on Vin's PC for two weeks in a row with every break fixed within two days, and leaves no empty ad columns on CNA and Mothership.

Once this is met, the project is finished: don't add features or polish, only fix real bugs.

## Safety and quality (every session)

Vin's first priority is that this project never gets him into security or legal trouble. Quality comes next. Take the time and add the free tools you need; ask before anything that costs money.

- **Secrets:** never commit keys, tokens, passwords or personal data. Use environment variables or Worker secrets, keep `.env*` and `.dev.vars` in `.gitignore`, and give `.env.example` names only. If a secret was ever committed, treat it as leaked: flag it for rotation, don't just delete the line.
- **Licences:** before adding any dependency, font, image, icon, sound, model, dataset or API, check its licence allows this use (including commercial use and redistribution in a public repo). Record what you add and its licence in `THIRD_PARTY_NOTICES.md`. Never copy code from somewhere without a compatible licence.
- **API and data terms:** read and follow each service's terms of use: rate limits, caching limits, required attribution, and whether public or commercial use is allowed. No scraping a site whose terms or robots.txt forbid it. Keep API keys server-side, and put rate limits and an origin allow-list on any proxy or Worker so it can't be abused or run up costs.
- **Personal data:** collect none unless the feature needs it, keep it on the user's device where possible, and add a short privacy note (what is collected, where it goes, how to delete it) to any app or extension that handles user data. Keep Singapore's PDPA in mind; browser extensions also need a privacy policy for store listings.
- **Trademarks and copyright:** don't use other companies' logos, names, characters, art or music unless clearly allowed. Fan projects carry a "not affiliated with or endorsed by" disclaimer and use no official assets.
- **Dependencies and CI:** prefer small, well-maintained, widely used packages; keep them patched (`npm audit`, `cargo audit`, Dependabot). Pin GitHub Actions to commit SHAs with least-privilege `permissions:` and never use `pull_request_target`. Extensions request the narrowest permissions that work.
- **Git identity:** commit and push only as `vincentwesley <221810966+vincentwesley@users.noreply.github.com>`, never as Claude or any other name. In a fresh environment, pass it on each commit (`git -c user.name=vincentwesley -c user.email=221810966+vincentwesley@users.noreply.github.com commit ...`) or set it in the repo before the first commit, and check `git log -1 --format="%an <%ae>"` before pushing. CI rejects any other identity.
- **When unsure:** don't guess on anything risky. Add it to `docs/next-session.md` under "Waiting on Vin" with what could go wrong and what you recommend, and carry on with the safe parts.
- **Design:** the shared palette, fonts and starter styles (`vincentwesley/house`) are a reference, not a rule. Adapt or drop fonts, colours and layout when another choice serves this project better; keep accessibility (contrast, reduced motion, keyboard use) either way.
