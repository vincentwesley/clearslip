# Clearslip

Clearslip is a Chrome extension that blocks ads and trackers and shows you what it blocked. Click the toolbar icon to see how many requests were blocked on the current page, which tracker hosts they came from, and which list (EasyList or EasyPrivacy) blocked them. A "Pause on this site" switch pauses Clearslip (network blocking and element hiding) on the current site and its subdomains, for sites that refuse visitors with an ad blocker; the tab reloads so it applies at once.

## What's new in 1.3.0
Harder for YouTube to notice, fewer broken players on ad-heavy sites (built-in stand-ins for blocked ad scripts), fresher lists, tighter permissions and sturdier pause and receipt handling. See [CHANGELOG.md](CHANGELOG.md).

## Report a problem
Click the toolbar icon, then "Report a problem". Clearslip copies a short diagnostics text (version, mode, paused or not, browser, the site's host name only, blocked counts) and opens a prefilled GitHub issue form in a new tab. You choose whether to submit it; Clearslip sends nothing itself.

## Hide something yourself
Click the toolbar icon, then "Hide something on this page". Move the pointer over the page, click the box you want gone, adjust its size with the Up and Down arrow keys, then press "Hide" (Esc cancels). Clearslip saves a CSS rule for that exact site and hides the element at once and on every later visit. The rule is stored only on your device (`chrome.storage.local`), applies to that exact site only (not its subdomains), and stops while Clearslip is paused there. To undo: open the side panel ("Full receipt"), find "Hidden by you on this site", and press "Show again" next to a rule or "Show all again"; the tab reloads. Up to 100 rules per site and 500 sites. The picker code runs on a page only after you click that button.

## What it blocks, and what it does not
- Blocks network requests to ad and tracker hosts using the EasyList and EasyPrivacy filter lists plus Clearslip's own small Singapore list (`lists/clearslip-sg.txt`), compiled at build time into Chrome's declarativeNetRequest rules.
- Counts shown are real, measured by Chrome. Nothing is estimated.
- Stops pop-up and pop-under ad tabs: a click that opens a tab on a known ad host (EasyList `$popup` hosts) is blocked, and Chrome shows its "blocked" page in that tab instead of the ad. Only whole ad hosts, and only when another site opens them. Pop-ups built from a site's own pages are not caught.
- Hides leftover ad boxes with CSS from the EasyList element-hiding rules (site-specific rules that match on text, such as `:has-text(...)`, are supported; rules needing scripts, `:xpath` and similar are skipped). Hidden elements are not counted in the popup.
- When a filter list blocks an ad script that a page's video player or layout depends on (Google's ad tag and IMA video-ad SDK, a few others), Clearslip answers with its own tiny stand-in file (`static/surrogates/`, written for Clearslip) so the page keeps working without the ad. Filter-list rules that strip tracking parameters from links are supported too (the current EasyList and EasyPrivacy have none). Nothing else in a URL is rewritten.
- Removes YouTube's own video ads (the pre-roll and mid-roll ads with the yellow progress bar) on youtube.com (including m.youtube.com and music.youtube.com) and in youtube-nocookie.com embeds: a small script in the page deletes the ad schedule from the player's data before the player reads it. The same script drops feed, search, sidebar, Shorts and masthead ads and the YouTube Premium pop-up and banners from YouTube's page data before they are drawn, along with the "Ad blockers are not allowed" warning YouTube attaches to a video's data. It changes nothing else, stores nothing and sends nothing. YouTube changes its ad delivery often, so ads can come back and this may break when YouTube changes; if videos will not play, pause Clearslip on YouTube. It cannot remove sponsor segments a creator records into the video, or ads YouTube stitches into the video stream itself. Removed video ads are not counted in the popup. "Pause on this site" on YouTube turns it off there; pausing another site does not turn it off inside YouTube players embedded on that site. If YouTube still refuses to play a video, the popup on YouTube says so and offers "Pause on YouTube"; there is no stronger workaround.
- Filter features that declarativeNetRequest cannot express are skipped at build time; the build report lists every skip with a reason.

## Privacy
Clearslip collects nothing and makes no network calls: no analytics, no remote rules, no remote code. Filter lists are fetched only on the developer's machine when rules are rebuilt. Stored locally in `chrome.storage.local`: the list of sites you paused Clearslip on, the rules you created with "Hide something on this page", and which ruleset mode is active. The privacy receipt (blocked hosts, request types and up to five URL paths per host with query strings removed) is kept in `chrome.storage.session`: in memory only, per tab, cleared when you close the browser or the tab, never written to disk, and not recorded for paused sites or incognito. The theme choice is kept in the extension's `localStorage`.

Full policy: [docs/PRIVACY.md](docs/PRIVACY.md). Store listing text: [docs/STORE-LISTING.md](docs/STORE-LISTING.md).

## Permissions
- `declarativeNetRequest`: blocks ad and tracker requests with the bundled rules, and applies the per-site pause rules.
- `declarativeNetRequestFeedback`: lets the popup read which rules matched on the current tab so it can show what was blocked.
- `storage`: remembers the sites you paused Clearslip on and the active ruleset mode, on your device only.
- `sidePanel`: opens the privacy receipt and credits in Chrome's side panel.
- `scripting` and access to all sites: needed to hide leftover ad boxes by adding a stylesheet to the pages you visit, and to run the YouTube video-ad script on YouTube. Clearslip sends nothing anywhere.
- `webRequest`: to list the requests Clearslip blocked on the page; observed locally, never sent anywhere. Clearslip does not change or delay any request with it.

The one content script declared in the manifest only asks the extension to add the stylesheet; it never reads or changes the page itself. On the few sites whose list rules match on text, Clearslip injects a small script (`procedural.js`) that reads element text locally and only sets `display:none` on matches. The YouTube video-ad script (`src/youtube.ts`) is registered with `scripting` on YouTube only, runs in the page's own context so it can see the player's data, and removes only ad entries from it; it never touches the page's elements. The element picker is not a content script: it is injected with `scripting` into the current tab only after you click "Hide something on this page", and needs no extra permission.

## Load unpacked
```bash
npm ci --ignore-scripts
npm run build      # compiles the rulesets, bundles into dist/
```
Open `chrome://extensions`, enable Developer mode, choose "Load unpacked" and select `dist/`. Requires Chrome 121 or newer. Works the same in Microsoft Edge 121 or newer: open `edge://extensions`, enable Developer mode, choose "Load unpacked" and select `dist/`.

## Development
```bash
npm run check      # typecheck + lint + unit tests
npm run test:e2e   # builds (with the test-only popup hooks), then headless Playwright against the unpacked extension (local only)
node scripts/render-icons.mjs   # re-render icon PNGs from static/icons/icon.svg
```

## Credits
Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo is all rights reserved (see NOTICE.md), not covered by the MIT licence.

## Licences
- Code: MIT, Copyright (c) 2026 Vincent Wesley.
- Filter rules: EasyList and EasyPrivacy, CC BY-SA 3.0. Credit: The EasyList authors (https://easylist.to/). Compiled rulesets are derived data under the same licence as a whole. `lists/clearslip-sg.txt` (Clearslip's own Singapore list) is MIT, Copyright (c) 2026 Vincent Wesley.
- Fonts: OFL (see `src/fonts/OFL.txt`). Character art in the credits card is all rights reserved.

Provided as is, without warranty.
