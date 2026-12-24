# Compiler spec (filter lists -> declarativeNetRequest)

Contract between the compiler (`src/compiler/`, `scripts/compile.ts`) and the runtime (`src/background.ts`, `src/popup.ts`). Change this file first, then the code.

## Inputs
- `lists/easylist.txt`, `lists/easyprivacy.txt`: pinned snapshots. `lists/SOURCES.json`: `[{ id, url, fetchedAt, sha256, lines }]`. Refreshed only by `npm run lists:update`.
- `lists/clearslip-sg.txt`: Clearslip's own list (MIT, ABP syntax, each filter cites benchmark evidence). Never downloaded: `lists:update` only re-records its sha256 in SOURCES.json (`LISTS["clearslip-sg"].url` is `""`).
- Integrity: `lists:update` records each list file's sha256 in SOURCES.json (it fetches with `node:https`; Node 24's `fetch` asserts on easylist.to); `scripts/check-release.ts` and a unit test fail when a list file's hash differs.
- `vendor/ubo/lists/` (2.2.0): uBlock Origin's lists and EasyList Cookie, unchanged, copied by `npm run ubo:update`. See "uBlock Origin's lists" at the end.
- Rule ids stay dense and sequential (maps are arrays indexed by id; hashed ids would change map shape and receipts).
- `lists/LICENSE`: CC BY-SA 3.0 notice + credit for EasyList/EasyPrivacy; states clearslip-sg.txt is MIT.

## Filter support (network filters only in milestone 1)
Each line parses to a typed filter or a skip with a reason code. Nothing is dropped silently.

| Syntax | DNR |
|---|---|
| `||host^`, `||host/path`, `|https://...`, plain substrings, `*`, `^`, trailing `|` | `urlFilter` (same anchors; DNR's `urlFilter` uses the same `||`, `|`, `^`, `*` semantics) |
| `/regex/` | `regexFilter` if RE2-safe (no lookaround, no backreferences, ASCII) and within the regex budget; else skip `regex-unsupported` / `regex-budget` |
| `$domain=a.com|~b.com` | `initiatorDomains` / `excludedInitiatorDomains` |
| `$third-party`, `$~third-party` | `domainType` |
| `$script`, `$image`, `$stylesheet`, `$xmlhttprequest`, `$subdocument`, `$font`, `$media`, `$websocket`, `$ping`, `$object`, `$other`, and `~type` | `resourceTypes` / `excludedResourceTypes`. No type given: all types except `main_frame` |
| `$match-case` | `isUrlFilterCaseSensitive: true` (default false) |
| `@@...` | action `allow` |
| `@@...$document` | action `allowAllRequests`, `resourceTypes: ["main_frame","sub_frame"]` |
| `||host^$popup` (optionally `$domain`, `$third-party`) | block, `resourceTypes: ["main_frame"]`, `domainType: "thirdParty"` unless given. DNR cannot tell a pop-up from other top-level navigations, so only whole hosts are blocked, never a site's own pages; other `$popup` blocks skip `popup-pattern` |
| `@@...$popup` | action `allow`, `resourceTypes: ["main_frame"]` (never `allowAllRequests`) |
| `$important` | higher priority (below) |
| `$badfilter` | removes the matching filter at compile time |
| `$redirect=NAME`, `$redirect-rule=NAME` (not exceptions) | `NAME` (any `:priority` suffix dropped) maps to a surrogate in `static/surrogates/` (`src/compiler/surrogates.ts`): noopjs/noop.js, noop.txt/nooptext, 1x1.gif/1x1-transparent.gif, googletagservices_gpt.js/googletagservices-gpt, google-ima.js/google-ima3. Action `redirect` to `extensionPath: /surrogates/<file>`, priority 2 (above block 1; an allow rule ties at 2 and wins). `resourceTypes` = the filter's types limited to the surrogate's (script for .js, image for gif, xmlhttprequest+other for txt); none left = skip. `$redirect` replaces the block; `$redirect-rule` is the same redirect (no separate block). Other names skip as before. Goes to ruleset `transforms` |
| `$removeparam=name` (plain `[\w.-]+` token, not an exception) | `redirect` with `transform.queryTransform.removeParams`, priority 1, `resourceTypes` main_frame + sub_frame unless the filter names types. Rules with identical conditions (per list) share one rule. Generic (no pattern) is allowed. Goes to `transforms` |
| `$domain=google.*` (entity) | expanded to `google.<tld>` for `ENTITY_TLDS` in `src/compiler/parse.ts` (com, co.uk, de, fr, it, es, ca, com.au, co.jp, co.in, com.br, com.sg, nl, pl, ru, com.mx, co.id, com.tr); the same for cosmetic `google.*##`. A `*` anywhere else skips (`domain-entity` / `entity-domain`) |

Skipped with a reason: cosmetic (`##`, `#@#`, `#?#`), `$redirect`/`$redirect-rule` whose name is not one of our surrogates (`option-redirect`, `option-redirect-rule`) or whose types do not fit the surrogate (`redirect-type`), regex/negated/bare `$removeparam` (`option-removeparam`), `$csp`, `$popunder`, `$rewrite`, `$replace`, `$header`, `$generichide`, `$elemhide`, `$genericblock`, scriptlets, unknown options, non-ASCII patterns that cannot be punycoded, and exception filters whose only purpose is one of the above.

## Priorities
| Rule | Priority |
|---|---|
| block | 1 |
| allow / allowAllRequests from the lists | 2 |
| `$important` block | 3 |
| per-site off (dynamic `allowAllRequests` and `allow`, runtime) | 100 |

## Outputs (written to `dist/rulesets/`, never committed)
The manifest always declares exactly these rulesets (`detail-ublock` and `cookies` came in 2.2.0):

| Ruleset id | File | Enabled by default | Content |
|---|---|---|---|
| `compact` | `compact.json` | yes | Same-option filters merged (pure-host block filters become one rule with a `requestDomains` array; otherwise identical rules deduped). Must be <= 30,000 rules. If it does not fit: keep every allow rule, then block rules in list order clearslip-sg-host, EasyPrivacy-host, EasyList-host, then pattern rules; report what was cut. |
| `transforms` | `transforms.json` | yes | Stand-ins for `fetch`/XHR on every site are `data:` addresses, so the page can't read Clearslip's id (`hideId`, `docs/SECURITY-REVIEW.md` 1). Every `redirect` action rule (surrogate redirects and removeParams); `compact` and `detail-*` hold only block/allow rules, so list refreshes there stay "safe". Enabled in both modes. Counts toward the static rule limits; Redirect rules are "unsafe" (limit 5,000, enforced by `scripts/check-release.ts`, which prints the count). Map entries use the compact shape `[listIndex, count, firstFilter]`. A paused site's dynamic `allowAllRequests` rule (priority 100, main_frame + sub_frame) outranks every compiled priority (<= 3), so paused sites bypass transforms too (`tests/compiler/transforms.test.ts`). |
| `detail-easylist` | `detail-easylist.json` | no | One rule per filter, no merging. |
| `detail-easyprivacy` | `detail-easyprivacy.json` | no | One rule per filter, no merging. |
| `detail-ublock` | `detail-ublock.json` | no | uBlock Origin's lists, one rule per filter. |
| `cookies` | `cookies.json` | no | EasyList Cookie. On only while "Cookie notices" is on; its map shows the blocks as "Cookie notices" in the receipt. |
| `detail-clearslip-sg` | `detail-clearslip-sg.json` | no | One rule per filter, no merging. Also merged into `compact`. Detail mode enables all `detail-*` rulesets. |

- Rule ids start at 1 and are dense within each ruleset.
- Regex budget: at most 1,000 regex rules across `detail-*` combined, and the same selection in `compact`.
- `map-<rulesetId>.json`: JSON array, index = rule id (index 0 is `null`), kept slim because the popup loads it on open. `detail-*`: each entry is the original filter text (a string); the list is implied by the ruleset id. `compact`: each entry is `[listIndex, count, firstFilter]` where `listIndex` indexes `LIST_IDS` and `count` is the number of merged filters.
- `report.json`: `{ generatedAt, sources, perList: { parsed, converted, skipped: { <reason>: n } }, rulesets: { <id>: { rules, regexRules } }, compactCut: n }`.
- `LICENSE`: copy of `lists/LICENSE`.

## Runtime behaviour
- On install and browser start: if `getAvailableStaticRuleCount()` allows both `detail-*` rulesets, enable them and disable `compact`; otherwise keep `compact`. If enabling fails, fall back to `compact`. Record the active mode in `chrome.storage.local` as `mode: "detail" | "compact"`.
- Per-site off: `chrome.storage.local` key `off: string[]` (hostnames). Each host has one dynamic rule (and all of them share one more, below): `allowAllRequests`, priority 100, `requestDomains: [host]`, `resourceTypes: ["main_frame","sub_frame"]`. Ids are positions from 1. One extra rule (id 1001, `allow`, priority 100, `initiatorDomains`: all paused hosts, 2.0.0) covers requests a page starts before Chrome has recorded its navigation, which `allowAllRequests` misses.
- Popup: `getMatchedRules({ tabId })` when opened, look each `{ rulesetId, ruleId }` up in the matching `map-*.json`, group by tracker host (the host of the filter pattern when it has one), show counts. In compact mode a merged rule is shown as its list plus the number of hosts it covers.
- Badge: `setExtensionActionOptions({ displayActionCountAsBadgeText: true })`.

## Checks
- Unit (Vitest): parser, converter, optimiser, emitter invariants (ids dense, compact <= 30,000, regex budget, every map entry present).
- Differential (Playwright, unpacked build): for a fixed corpus of real request tuples (`tests/e2e/corpus.json`: url, type, initiator), Chrome's own `declarativeNetRequest.testMatchOutcome` on the detail rulesets must agree with `@ghostery/adblocker` loaded with the same supported filters. Disagreements are listed; each one is either fixed or recorded with a reason in `tests/e2e/known-differences.json`.

## Cosmetic filtering (milestone 2)
Code: `src/compiler/cosmetic.ts` (parser, tables), `src/lib/cosmetic.ts` (per-frame selection), `src/content.ts`, `src/background.ts` (`injectCosmetic`).

### Compile
Supported: `##sel` (generic), `a.com,~b.com##sel` (specific, with negations), `#@#` (exception: `host#@#sel` specific or generic-on-site; `#@#sel` with no host removes `sel` from the generic list and from every `hide` entry; an exception with only negated domains, `~a.com#@#sel`, is skipped as `exception-negated-only`), pure-host network flags `@@||host^$generichide` and `@@||host^$elemhide`. Top-level commas in a selector split it into one selector each. Plain `:has()` and `:not()` are standard CSS and pass. Other `$generichide`/`$elemhide` forms keep their network skip reason (`option-generichide`, ...).

Skipped, counted in `report.json` `cosmetic.skipped`: `procedural` (`##` lines with `:has-text(`, `:-abp-`, `:xpath(`, `:matches-*`, `:upward(`, `:remove(`, `:style(`, `:contains(`, `:if(`, `:if-not(`, `:nth-ancestor(`, `:min-text-length(`, `:watch-attr(`, `:others(`, `:-js-*`), `scriptlet` (`##+js`, `#$#`, `#%#`), `html-filter` (`##^`), `procedural-unsupported`, `procedural-syntax`, `procedural-regex`, `procedural-generic` (see below), `domain-invalid`, and `unsafe-selector`: any selector with a trailing backslash, `{`, `}`, `/*`, `*/`, `@`, `<`, control characters, backslash-newline, or unbalanced quotes/brackets/parentheses. List text is third-party data turned into CSS; nothing may leave the selector position or swallow the next rule.

Outputs in `dist/rulesets/` (CC BY-SA data, with the other rulesets):
- `cosmetic-generic.css`: `selector{display:none!important}`, one selector per rule so one invalid selector cannot disable others. Plain names (`.a`, `#b`), which are always valid, share a rule, 100 at a time (2.4.0, `toCss`): 555 KB became 243 KB, and Chrome reads it in 5 ms instead of 8. A generic selector that ends in a bare `*` is skipped (`any-element`).
- `cosmetic-generic.json`: the same selectors as an array, same order (deduped, global exceptions removed).
- `cosmetic-specific.json`: `{ hide, unhide, notHide, genericOff, noGeneric, noCosmetic }`. `hide`/`unhide`/`notHide`/`genericOff` map a host to a selector array. `unhide[h]` = selectors not hidden at all on `h` (generic or specific): from `h#@#sel` and from `~h##sel` on a rule with no positive domain. `notHide[h]` = `sel` from `a,~h##sel` (rule has positive domains): removed from the collected specific `hide` selectors only, never from the generic list. `genericOff[h]` = the subset of `unhide[h]` that is in the final generic list (so the runtime never scans the generic array). `noGeneric`/`noCosmetic` are host arrays from the two network flags.
- `report.json` `cosmetic`: `{ generic (after global exceptions), specificHosts, specificRules, exceptions, noGeneric, noCosmetic, skipped }`; printed in the compile summary.

### Runtime
- `content.ts` (`<all_urls>`, `document_start`, `all_frames`, `match_about_blank`) sends `{ type: "cosmetic" }` and does nothing else; it never touches the DOM. In a page Chrome loads ahead of a click (`document.prerendering`) it adds that page's address, because `sender.tab.url` is still the page before it, and the top frame sends `{ type: "shown" }` when the page is opened: then its empty boxes are tidied and its receipt starts, with what was blocked meanwhile (`ahead` in `src/background.ts`).
- The handler accepts it only when `sender.tab` is set and `sender.id` is ours; it ignores the message body, except the address of a page loaded ahead. Site host = `sender.tab.url`, frame host = `sender.url` (falls back to the site host for `about:blank`/`srcdoc`), target = `sender.documentId` (since 2.4.0; a frame may show another page by the time a style arrives). Other message types keep the extension-page-only check.
- Nothing happens if the site host or a parent domain is in `off`, or the site (or a parent) is in `noCosmetic`.
- `planCosmetic(site, frame, specific)`: walk the frame host's suffixes (`a.b.example.com`, `b.example.com`, `example.com`; never the bare TLD); `hide` = `hide` for those suffixes minus `unhide` and `notHide`. Generic part: none if the site (or a parent) is in `noGeneric`; the packaged file if no `genericOff` entry applies (nearly always); otherwise `genericOff` lists the selectors to leave out and the worker builds generic-minus-those (fetching `cosmetic-generic.json` lazily, cached per frame host). Plus a CSS string of the specific `hide` selectors.
- Injection: `chrome.scripting.insertCSS({ target: { tabId, frameIds: [frameId] }, origin: "USER", files | css })` (Chrome allows exactly one of `files`/`css` per call, so up to two calls, run in parallel). USER origin means an author `!important` rule cannot undo the hiding. No `web_accessible_resources`.
- The JSON is fetched from the package lazily and cached for the worker's lifetime. Flash of an ad box before the first message round trip is possible; accepted for this milestone.
- Needs `scripting` and `host_permissions: ["<all_urls>"]`.


## Receipt (milestone 3)
- Source (2.3.0): `declarativeNetRequest.onRuleMatchedDebug`, which names the exact rule Chrome applied to each request. Chrome offers it only to extensions loaded from a folder, the only way Clearslip is installed. `tabId >= 0`, not `main_frame`. `rulesets/quiet.json` (written by `scripts/compile.ts`) holds the ids of rules that block nothing (allow rules, `removeparam`), so they are not counted. Until 2.2 it was `webRequest.onErrorOccurred`, which could not tell Clearslip from another blocker and missed requests answered with a stand-in file.
- A rule applied between the answer to the page's own request (`webRequest.onResponseStarted`) and the commit below belongs to the new page: a fast page asks for its first files a few milliseconds before Chrome reports the commit. Those wait in `early` and are counted right after the reset; after 3 seconds without a commit (a download) they go to the old page.
- Reset ("Receipt reset"): the receipt starts over only when the visible document really changes. `webRequest.onBeforeRequest` (`main_frame`) only records the URL as pending for the tab, and only when `documentLifecycle === "active"` and `frameType === "outermost_frame"` (not prerenders or fenced frames). `tabs.onUpdated` with `changeInfo.status === "loading"` then commits it when `tab.url` (readable through `<all_urls>`, no new permission) equals the pending URL (fragment ignored): `commitsPage` in `src/lib/receipt.ts`. Measured in Chrome (headless Playwright): a 204 response and a download fire `onBeforeRequest` and `onResponseStarted` but no `tabs.onUpdated`, so they never commit; a reload fires `loading` without `url`, which is why `tab.url` is compared instead of `changeInfo.url`; `pushState` and `#fragment` changes fire `loading` with a new `url` but no request, so nothing is pending and they do not reset. Neither signal alone works (requests fire for non-commits, `onUpdated` fires for same-document changes); together they do. Fallback for a page swapped in without a request (prerender activation): the tab has no receipt yet, or the host of `tab.url` differs from the receipt's site. Known limitation: a same-host back/forward-cache navigation has no request, so it keeps the previous page's receipt. A non-http(s) page deletes the receipt. If the worker wakes mid-page, the first blocked event adopts the tab's current page via `tabs.get`.
- Page-controlled names: request hosts must pass `isValidHost` (else the request is not recorded), and every lookup keyed by one uses `Object.hasOwn`, because `constructor` is a valid host name.
- Store (`src/lib/receipt.ts`, pure): `chrome.storage.session` key `receipts`, `{ [tabId]: { site, loadedAt, touched, blocked, hosts: { [host]: { count, types, paths } } } }`. Memory only, cleared when the browser closes, never `storage.local`. Default access level (extension pages only). Writes are debounced (150 ms). Deleted on `tabs.onRemoved`.
- Caps: 200 hosts per tab (first-seen host dropped), 50 tabs (least recently touched dropped), 5 distinct paths per host, path 200 chars. Only the pathname is stored: query strings and fragments are removed before storing.
- Not recorded: paused sites (site or parent in `off`), incognito tabs (`tab.incognito`; the extension is not incognito-enabled by default, the check is defence in depth).
- List attribution: each host keeps up to five of its rules as `ruleset#id`; the side panel looks the first one up in `map-<ruleset>.json` (`ruleInfo`), in compact mode too. `_session` rules are uBlock Origin's for YouTube, `_dynamic` ones are paused sites and count for nothing.
- UI: counts are real (requests blocked, distinct hosts listed); no bytes or time estimates. "Copy receipt" writes plain text (site, ISO time, counts, hosts) via `navigator.clipboard.writeText` on click. All page-derived text is set with `textContent`.

## Zapper (milestone 4)
Code: `src/picker.ts` (injected UI), `src/lib/selector.ts` (generator), `src/lib/zaps.ts` (store), `src/background.ts`, popup button, side panel section. No new permission: `scripting` and `<all_urls>` already cover `executeScript`, which needs no user gesture and no `activeTab`.
- 2.3.0: a see-through veil lies over the page while picking, so a frame can be picked as a whole and nothing underneath is pressed; `elementsFromPoint` finds what is under it. Keyboard: Left and Right go to the box before and after, Up around it, Down into it, Enter chooses. Each step is read out through the toolbar's status line.
- Start: the popup button sends `{ type: "startPicker", tabId }` (extension pages only). The worker refuses unsupported or paused pages, then runs `chrome.scripting.executeScript({ target: { tabId }, files: ["picker.js"] })` (top frame only). `picker.js` is a separate esbuild IIFE (a classic script), not a content script in the manifest.
- Picker: idempotent through an isolated-world flag (a second injection does nothing); the flag is cleared on cleanup. One host element on `documentElement` with a closed shadow root holds the highlight box and the toolbar (constructed stylesheet, so page CSP cannot break it; text via `textContent`). Window-level capture listeners: `pointermove` highlights; `click` selects and the whole press sequence (`pointerdown/up`, `mousedown/up`, `click`, `auxclick`, `dblclick`, `contextmenu`) gets `preventDefault` + `stopImmediatePropagation` unless it starts in the toolbar. ArrowUp widens to the parent, ArrowDown narrows back, Escape or Cancel removes every listener and node. `html`, `body` and the picker's own nodes are never selectable. Limitation: a page handler registered earlier on `window` in the capture phase still runs; picking needs a pointer (arrows and the buttons are keyboard-operable, focus moves to "Hide" after a pick).
- Selector (`buildSelector`): `#id` when the id is unique and stable (no 4+ digit run, no 16+ hex chars, no CSS-in-JS prefix with digits, at most 40 chars); else `tag.class...` with at most 3 stable classes plus `:nth-of-type(n)` only when a sibling has the same tag and classes; climbs at most 4 ancestors joined by ` > ` until `querySelectorAll` returns exactly the element, stopping at an ancestor with a stable id. Ids and classes go through `CSS.escape`. Result must be at most 300 characters and pass `safeSelectors` as exactly one selector, else the toolbar says it cannot build a safe rule.
- Save: picker sends `{ type: "zap", selector }`. The worker accepts only `sender.tab` set, `sender.frameId === 0`, `sender.id` ours; site = `hostFromUrl(sender.tab.url)`; re-validates with `validSelector`; `addZap` stores `chrome.storage.local.zaps = { [host]: string[] }` (de-duplicated, 100 per host, 500 hosts; at a cap it refuses with `limit-selectors` / `limit-hosts` and the toolbar says so), then `insertCSS({ target: { tabId, allFrames: true }, origin: "USER" })`.
- Apply: `injectCosmetic` adds `zapCss(zaps, site)` for every frame on later loads. Exact host only, no inheritance from parent domains. Applies even where a list says `noCosmetic` (it is the user's own rule); a paused site (site or parent in `off`) gets nothing.
- Manage (extension pages only, fields validated): `getZaps { host }`, `removeZap { host, selector }`, `clearZaps { host }`. The side panel lists them under "Hidden by you on this site" and reloads the tab after a change. Stored data is re-cleaned by `cleanZaps` on every read; lookups use `Object.hasOwn`.

## Reliability (1.2.0)
- Pause: the popup and side panel show a site as paused when it or a parent domain is in `off` (`siteIsOff`, same match as the DNR rule). Turning a host back on removes it and every paused parent (`withSite`). `setSiteOff` reconciles the DNR site rules first and persists `off` only if that succeeds; every worker start re-runs `reconcile` (a no-op when rules match storage). `init` runs the video-ads sync, mode choice and reconcile with `Promise.allSettled`, so one failure does not skip the others.
- `hostSuffixes`: IPv4/IPv6 literals are one host, never a suffix walk.
- Receipt: when the 200-host cap drops a host the tab is marked `capped` and shows "200+"; `saveReceipts` on a failed `storage.session.set` (quota) drops the oldest half of the tabs and retries once; the pending debounced write is flushed on `runtime.onSuspend`.
- Zaps: after inserting a site's zap CSS, the background counts each selector's matches with a read-only `scripting.executeScript` after DOMContentLoaded; selectors matching more than `MAX_ZAP_MATCHES` (3) are left out of the sheet for that load (`narrowZaps`) but stay stored.

## Procedural cosmetic filters (`#?#`, `#@?#`)
Code: `src/compiler/procedural.ts` (parser, AST), `src/lib/procedural.ts` (matcher, per-frame selection), `src/procedural.ts` (isolated-world script), `injectCosmetic` in `src/background.ts`.
- Grammar: one plain CSS prefix, then any sequence of `:has-text(text)`, `:has-text(/re/flags)`, `:-abp-contains(...)` (same), `:has(inner)`, `:-abp-has(inner)` (same); `inner` may itself be procedural. Nothing else may follow a step (no trailing CSS or combinators). Anything else (`:xpath`, `:matches-*`, `:upward`, `:remove`, unknown) is skipped as `procedural-unsupported`; bad parentheses or empty text `procedural-syntax`; regex that fails `new RegExp`, is over 200 chars or uses flags other than `i m s u` `procedural-regex`; no positive domain `procedural-generic` (too costly on every page).
- No text step anywhere (only `:has` with plain CSS): emitted as an ordinary site CSS selector (native `:has()`, `-abp-has` rewritten), through `safeSelectors`.
- Text steps are case-sensitive substring tests on `textContent` (first 20,000 chars); regex flags `i m s u`.
- `cosmetic-procedural.json`: `{ hide: host -> [{k, c, o}], unhide: host -> [k] }`. `k` = filter body as written; `c` = CSS prefix (`*` if none); `o` = steps `["t", text]`, `["r", source, flags]`, `["h", {c, o}]`. `unhide` comes from `host#@?#body` and from `~host` in a rule's domains. Entity domains expand as everywhere else. Bundled data, not a DNR ruleset; the manifest rule_resources set is unchanged. `report.cosmetic.proceduralRules` counts rules (per host).
- Runtime: for a frame whose host suffixes have rules (after exceptions; none if the site is paused or `noCosmetic`), the worker runs `executeScript({files:["procedural.js"]})` then `executeScript({func,args})` with the rules. The script (isolated world) hides matches with `style.setProperty("display","none","important")` (remembered in a WeakSet), re-runs on DOM mutations through one MutationObserver, at most once per 100 ms, and skips a rule for a pass if its prefix matches more than 5,000 elements. Frames without rules get nothing.

## Generic cosmetic CSS cost (measured 2026-11-28, v1.2.0)
`npm run build && node scripts/measure-cosmetic.ts`: headless Chromium, synthetic page of 5,000 elements, `rulesets/cosmetic-generic.css` (522 KiB, ~13.6k selectors) injected as one `<style>`, median of 7 loads, style-recalc time from CDP `Performance.getMetrics` (`RecalcStyleDuration`):

| | recalc |
|---|---|
| trivial one-rule sheet (baseline) | ~1.4 ms |
| generic sheet | ~33-43 ms (two runs) |

Measured again for 2.4.0 on the same kind of page (Chromium 159, median of 11, reading the sheet + first style pass): 19.5 ms before, 13 ms after. One uBlock Origin rule, `#cmdTextDisplay ~ *`, took 4 ms of it, because Chrome had to try it on every element; it is left out (`#cmdTextDisplay` itself is still hidden). Whole page, 5,000 elements and three frames, main-thread time: no blocker 93 ms, Clearslip 155 ms, uBlock Origin Lite 146 ms, which has no generic hiding rules by default. Looking names up per page instead of sending the sheet stays off the table: it needs the content script to read every page.

## YouTube video ads (1.2.0, workstream B)
Two engines since 2.0.0, one registered at a time (`videoAdScripts` in `src/lib/ytads.ts`, choice in `src/lib/ytchoice.ts`, saved as `youtube` = `{engine: "ubo" | "own", askAgain}`; anything unknown reads as the default, `ubo` and `true`).
- **`ubo`** (`vendor/ubo/`, built by `scripts/ubo-build.ts` into `dist/ubo/`): `page.js` (MAIN), `dom.js` (ISOLATED), `page.css`, and `requests.json`, kept as *session* rules because Chrome forgets those by itself when the engine changes hands across versions. `ubo-lib.ts` reads the lists: `!#if` as uBlock Origin Lite's Chrome build does (an unknown name stops the build), exceptions, and which rules ask again (`asksAgain`). `*-once.js` are the same files without those. One thing is Clearslip's own: `dom.js` runs its rules once more when the text of an inline script arrives after its tag (`LATE_TEXT`). uBlock Origin's scriptlet only looks when the tag appears, and in our tests Chrome's parser paused between the two on up to half of the loads. Skipped: `replace=` (Chrome can't rewrite an answer; the scriptlets do it), `:has-text` for the TV site, `removeparam`/`urlskip` tidying, and the `videoplayback?expire=` rule, which is written against today's date and would block every video from 1800000000 (15 January 2027).
- **`own`**: `src/youtube.ts`, built twice: `youtube.js` and `youtube-once.js` (`__ASK__` false: no reload, no edit of a request, no change to the player's own checks). Everything below is about this one. Status in the popup (`src/lib/ytstatus.ts`) serves both.
- Registration: `*://*.youtube.com/*` and `*://*.youtube-nocookie.com/*` (bare host plus every subdomain: www, m, music), `allFrames` (embeds), `document_start`. A paused YouTube host is excluded as `*://*.<host>/*`, so pausing m.youtube.com leaves www and music running. Pausing the site that embeds a player does not reach into the player's frame.
- Paths: `JSON.parse` (prefiltered), `Response.prototype.json` and XHR `response` with `responseType: "json"` on `/youtubei/`, XHR `response`/`responseText` with `responseType: ""`/`"text"` on `/youtubei/` (only when `readyState === DONE`; parsed with the native `JSON.parse`, pruned, re-serialised only if something was removed, cached per request; a body that does not parse is returned unchanged), and setters on `window.ytInitialPlayerResponse`/`ytInitialData`. If the page redefines either with `Object.defineProperty`/`Reflect.defineProperty` and a `value`, the value is pruned first. Not covered: a page-defined getter, or delete then assign. All wrappers are `Proxy`s, so `toString` stays native.
- Prefilter: `mightHaveAds` is one regex built from the same lists the pruner uses (`AD_KEYS`, `AD_RENDERERS`, `AD_MARKERS` as `"key"` tokens, plus the `nforcementMessageViewModel"` suffix), so it cannot drift; a unit test runs one fixture per pruning path and requires both `pruneAds > 0` and `mightHaveAds === true`.
- Playback data: `streamingData`, `videoDetails` and `playabilityStatus` are never pruned; only the ad keys, ad list entries and properties holding only an ad renderer are.
- Status in the popup (1.5.0, `src/lib/ytstatus.ts`): while the popup is open on a YouTube host it runs a read-only function in the page's world once a second (`scripting.executeScript`, `world: "MAIN"`) that reads the player's own response, its `ad-showing` class and the top bar's logo. Nothing waits in the page for it: until 1.4.0 the script posted `clearslip:yt-blocked` messages, which any page could listen for. An error response with no `reason` and no `errorScreen` counts as refused, because Clearslip removes the enforcement screen itself.
- Premium (1.5.0): the first page data whose top bar shows the `YOUTUBE_PREMIUM_LOGO` icon turns every hook into a pass-through for the life of the page.
- Cost (`node scripts/bench-ytads.ts`, 2.10 MB synthetic `ytInitialData`, Node 24, Windows laptop under parallel load; ranges over runs):

  | Step | 1.1.1 | 1.2.0 |
  |---|---|---|
  | `mightHaveAds`, no ads (full scan) | ~11-19 ms (20 `includes` scans) | 2.5-3.7 ms (one regex) |
  | `mightHaveAds`, ad near the start | ~0 ms | ~0 ms |
  | `pruneAds`, full walk | ~75 ms | 31-53 ms (`Set` lookups, `for-in` instead of `Object.keys`) |
  | `JSON.parse` of the same text, for scale | 14-35 ms | same |

  The 1 ms target for a full miss on 2 MB is not met: even a single `String.prototype.includes` of one needle costs ~0.8 ms on this payload, so any check of 20 tokens in JS sits above it. The prefilter is about a tenth of the `JSON.parse` it guards, stops at the first hit, and most YouTube `JSON.parse` calls are small.
`$popup` audit (`npm run audit:popup`, developer machine only; Tranco top-1M cached in `.cache/`), 2026-11-28: 3290 main_frame block hosts, 3270 unrestricted, 20 with `$domain`. Tranco top-10k hits: 62 unrestricted (ad/popunder networks, kept blocked), 9 restricted. Allowed in `lists/clearslip-sg.txt` as popular link destinations: bit.ly, t.co, t.ly, short.bitchute.com, s.click.aliexpress.com, temu.com, binance.com. Guarded by `tests/compiler/popup-allow.test.ts`.

## `$method` (2.0.0)
`method=get|post` becomes `requestMethods`, `method=~get` becomes `excludedRequestMethods`. A mix of both, or a method Chrome doesn't know, is skipped as `option-method`.

## uBlock Origin's lists (2.2.0)
Code: `scripts/ubo-lists.ts` (which files, what is left out), `scripts/ubo-build.ts` (page scripts), `src/compiler/*` (rules), `src/lib/sitescripts.ts` + `src/sitescripts.ts` (runtime).

**What goes in.** `ublock` = filters (all years), badware, privacy, quick fixes, unbreak, resource abuse and link shorteners. `cookies` = EasyList Cookie and uBlock Origin's own cookie list. `!#if` parts are read as uBlock Origin Lite's Chrome build reads them. Left out, counted by `leftOut()`:
- `never`: rules about paywalls, sign-in, paid plans, captchas, age checks or copy protection (`NEVER`, `NEVER_REQUEST`), by CLAUDE.md. The regexes would rather drop a harmless rule than let one of these in.
- `youtube`: the YouTube engine has its own copy; a rule that names YouTube beside other sites loses only YouTube (`withoutYoutube`), so "Clearslip's own" really runs alone.
- `dated`: a rule with a date in it goes wrong by itself in a copy that isn't refreshed.
- The "annoyances" lists apart from cookies: they reach into sign-in walls. Clearslip's own `static/clutter.css` handles YouTube's Shorts shelves and Premium offers instead.

**More options than before.** `from=`/`to=`/`denyallow=` (`requestDomains`, `excludedRequestDomains`), `all`, uBlock Origin's short names (`1p`, `3p`, `css`, `frame`, `xhr`, `ghide`, `ehide`, `shide`), several uses of `redirect=` and all its stand-in files (`surrogates.ts`, copied to `dist/ubo/res/`). Still skipped with a reason: `$csp`, `$permissions`, `$replace`, `$urlskip`, `$header`, `redirect-rule` with a second condition Chrome can't express, HTML filters (`##^`).
- `redirect-rule=` means "only if another rule blocks it". Chrome can't say that, so `src/compiler/covered.ts` settles it at build time: the rule stays only if a blocking filter covers the same address for the same types and sites, narrowed to what that filter blocks. The rest are skipped as `redirect-rule-uncovered`, and ones without a pattern as `redirect-rule-any`. 2.2.0 didn't do this: `||indiatimes.com^$image,redirect-rule=1x1.gif` would have replaced every picture there.
- An option value holding a regex with commas is refused as `option-syntax`, never half-read.

**Regexes.** Chrome refuses a regex rule whose RE2 program is over its memory limit, and then drops the rule without a word. Estimating the size was wrong too often, so it is measured: `npm run regex:measure` asks Chrome's `isRegexSupported` about every candidate and writes the refused ones to `src/compiler/re2-measured.json`. Run it after a list refresh (it holds only the regexes the estimate gets wrong); the differential test fails when Chrome refuses one.

**Hiding steps.** All of uBlock Origin's: `:has-text`, `:upward`, `:matches-css` (`-before`, `-after`), `:matches-attr`, `:matches-path`, `:matches-media`, `:min-text-length`, `:others`, `:xpath`, `:not`, and the actions `:remove`, `:remove-attr`, `:remove-class`, `:style`. Not `:shadow` and `:watch-attr`. A `:style()` alone becomes plain CSS when its declarations are harmless (no `url(`, no `@`).

**Page scripts.** 98 of uBlock Origin's scriptlets for about 23,000 sites. `ubo-build.ts` writes one file per scriptlet, each holding the sites and arguments it is for and doing its own look-up, and `ubo/sites.json`, which says which files a site needs.
- They must run before the page's first script. Registering all 29,000 address patterns up front costs every page 12 ms and takes Chrome over a second, so a site's files are registered while its page is being fetched (`webRequest.onBeforeRequest`, observe-only), which takes about 5 ms and beats the answer. The last 30 sites stay registered, in memory only. If a file still comes too late, it is injected at once when the frame reports in; `ubo/ran.js` marks frames that already have theirs, in the extension's own world where a page can't see it.
- Never registered for incognito windows (they get the late injection), paused sites or YouTube.
- `host>>` rules cover every frame inside that site, through `location.ancestorOrigins`.
- `scripts/build-id.mjs` covers every file that decides what is in the build; add new ones there.

**Oracle.** The differential test compares with `@ghostery/adblocker` on 97% agreement or better; each difference is in `known-differences.json` with its reason.

## Empty ad boxes (2.3.0)
Code: `src/boxes.ts` (isolated world, top frame only, never on YouTube), `src/lib/adnames.ts` (names and labels, pure), `tidyBoxes` in `src/background.ts`, `tests/e2e/boxes.spec.ts`.
- Start: 0.6, 2.5 and 7 seconds after the page has loaded, then 1.5 seconds after the page last changed, at most 40 times. About 40 ms once and 5 ms after that on a page of 4,600 elements.
- A slot is an element whose id or class says "ad" as a word of its own (`isAdName`). It counts as empty when it holds no text except an ad's label ("Advertisement", "Iklan"), no picture, video, form field, frame with something in it, background picture or shadow content.
- From the slot it climbs to the largest box around it that is just as empty (at most 8 levels), and never to `main`, `article`, a form, a table or the page's header, menu or footer, nor past a neighbour that is only waiting to be shown (a closed tab, a lazy picture).
- An empty box beside other content is a column. Then the widest neighbour may use the room: grid tracks without content go to 0 and its own to `1fr`, a flex item gets `flex: 1 1 0%`, a floated one a larger share. Kept only if it really grew by 60% of the room and nothing spilled over; otherwise undone.
- A change inside a closed box brings it back, for good if there is something to see. A resize undoes everything and measures again.
- Columns the person hid with "Hide something" give their room the same way, with the switch off too.

## Comparing with uBlock Origin Lite (2.3.0)
`npm run bench:rules` asks Chrome (`declarativeNetRequest.testMatchOutcome`) what each blocker does with the busiest third-party requests on the web, as DuckDuckGo's Tracker Radar counted them. No network, no timing, 15 seconds. Results: `docs/benchmark/README.md`. It is also how to spot a rule that blocks something needed: look at "only Clearslip" under "needed".
