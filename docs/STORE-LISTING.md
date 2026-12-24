# Chrome Web Store listing (paste-ready)

> **History, not a guide.** Clearslip left the Chrome Web Store for good (Vin's decision, 11 Dec 2026) and may never go back to any store: its YouTube part breaks YouTube's terms. Nothing here is kept up to date.

Version 1.3.0. Images in `docs/store/`: screenshots (1280x800) `1-popup.png`, `2-receipt.png` (Clearslip's own UI only; no screenshots of third-party sites, whose photos and logos are not ours to publish) and small promo tile (440x280) `promo-440x280.png`. Regenerate with `npm run build:e2e && npx playwright test -c tests/store/playwright.store.config.ts` (live network, local only; `--grep promo` for the tile alone).

## Name
Clearslip

## Short description (68 chars, limit 132; comes from the `description` in `static/manifest.json`, keep them the same)
Blocks ads, trackers and YouTube ads, and shows you what it blocked.

## Detailed description
Clearslip is an ad blocker and tracker blocker. It blocks requests to ad and tracking servers on the websites you visit, removes YouTube's own video ads, and shows you what it blocked on each page. Pages are cleaner and fewer trackers can follow you around the web.

It works as soon as you install it. There is no account, no sign-in and nothing to set up.

HOW TO USE IT
1. Install Clearslip. Blocking starts straight away on the websites you visit.
2. Click the Clearslip icon in the toolbar to see how many requests were blocked on the page you are on, and which ad and tracker companies' servers they came from.
3. Click "Full receipt" to open a detailed list in Chrome's side panel.
4. If a website refuses to work with an ad blocker, use the "Pause on this site" switch. Clearslip turns off for that site only and the page reloads.
5. If something is broken, click "Report a problem" to copy the details and open a prefilled GitHub issue (nothing is sent automatically).
6. To remove an annoying box that is still showing, click "Hide something on this page" and then click the box. Clearslip remembers it for that site. You can undo it in the side panel.

WHAT IT BLOCKS
- Ads: requests to advertising servers, using the EasyList filter list.
- Trackers: analytics and tracking scripts, using the EasyPrivacy filter list.
- A small extra list for Singapore websites.
- Empty ad boxes left behind on the page are hidden.
- When an ad script a video player needs is blocked, Clearslip gives the page a small built-in stand-in so the video still plays.
- YouTube's own ads are removed: video ads before and during videos, ads in the feed, search, sidebar and Shorts, and the YouTube Premium pop-ups and banners.

PRIVACY
Clearslip does not collect, send or sell any data. It makes no network requests of its own and has no analytics. Your paused sites and hidden boxes are saved only on your own device. The list of blocked requests is kept in memory and cleared when you close the browser.

LIMITS
- Sponsor segments that creators record into their YouTube videos are not removed. YouTube changes its ads often, so some may get through until Clearslip is updated, and if YouTube videos will not play, pause Clearslip on YouTube.

Filter lists by The EasyList authors (https://easylist.to/), CC BY-SA 3.0. Clearslip is open source (MIT): https://github.com/vincentwesley/clearslip

## Category
Privacy & Security (listed in https://developer.chrome.com/docs/webstore/best-practices, checked 2026-11-14).

## Single purpose
Blocks ads and trackers on web pages, including YouTube video ads.

## Permission justifications
- `declarativeNetRequest`: blocks ad and tracker requests with the bundled rules, answers a few blocked ad scripts with small bundled stand-in files so pages keep working, and applies the per-site pause.
- `declarativeNetRequestFeedback`: lets the popup read which rules matched on the current tab so it can show what was blocked.
- `storage`: remembers the sites you paused Clearslip on, your hide rules and the active ruleset mode, on your device only; keeps the in-memory privacy receipt.
- `sidePanel`: opens the privacy receipt and credits in Chrome's side panel.
- `scripting`: injects the cosmetic stylesheet that hides leftover ad boxes and your hide rules, a small script that, only on sites with text-matching hide rules, reads element text locally to hide matching ad boxes (it only sets display:none and sends nothing), the element picker, which runs only after you click "Hide something on this page", and, on YouTube only, a script that removes ads from YouTube's page and player data before they are shown.
- `webRequest`: observe-only; lists the requests Clearslip blocked on the page for the privacy receipt. Clearslip does not change, delay or send anything with it.
- Host access `<all_urls>`: ad boxes and trackers can be on any site, so Clearslip must add its hiding stylesheet and block requests on every site you visit, and run its ad-removal script on YouTube; it sends nothing anywhere.

## Remote code
No. All code, filter rules and lists are bundled in the package; nothing is downloaded or evaluated at run time.

## Data usage disclosure
- Collects none of the listed categories: personally identifiable information, health, financial and payment, authentication, personal communications, location, web history, user activity, website content. (Blocked-request hosts and paths are processed only in memory on the device for the receipt and never leave it.)
- Certify: I do not sell or transfer user data to third parties outside the approved use cases; I do not use or transfer user data for purposes unrelated to the item's single purpose; I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL
https://github.com/vincentwesley/clearslip/blob/main/docs/PRIVACY.md
