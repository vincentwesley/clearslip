# YouTube in Clearslip (personal build)

Clearslip is for Vin's own use and is in no store (Vin's decision, 11 Dec 2026 and 1 Jan 2027). Getting past YouTube's
ad-blocker checks goes against YouTube's Terms of Service, so this part stays out of any store build, and using it
carries a small risk to the Google account you watch with. Pause Clearslip on YouTube (popup switch) to turn it all off.

## Two scripts, one at a time (2.0.0)
| | uBlock Origin's rules (the default) | Clearslip's own |
|---|---|---|
| Where | `vendor/ubo/`, built into `dist/ubo/` (GPL-3.0) | `src/youtube.ts` (MIT) |
| Who fixes it | The uBlock Origin volunteers, on 33 different days in the last 7 months. `npm run ubo:update` brings their newest rules in | We do |
| Ads in the feed, search, sidebar | Hidden on the page, by EasyList's rules | Deleted from YouTube's data, then hidden as well |
| When YouTube refuses a video | Asks again as the web player's "channel" page or with other player settings, by changing one of YouTube's own inline scripts before it runs | Asks again the same ways, by changing the request as it is sent |

The side panel has the choice under "YouTube", with **"Ask again when YouTube refuses a video"**. With that off, both only take ads out of what YouTube sends; neither ever changes a request. Premium accounts are left alone: Clearslip's own script stops altogether, and uBlock Origin's looks for the Premium logo before it asks again and otherwise only deletes ad entries, which Premium pages don't have.

They never run together: each would reload the other's videos.

### Bringing in newer rules
A job on GitHub does this every six hours and opens one pull request when YouTube's rules have changed (`.github/workflows/newest-rules.yml`, [RELEASING.md](RELEASING.md)). By hand:
```
git clone --depth 1 https://github.com/gorhill/uBlock
git clone --depth 1 https://github.com/uBlockOrigin/uAssets
npm run ubo:update -- uBlock uAssets
npm run check && npm run test:e2e
```
It prints every rule that came and went. Read them. The build stops when a rule uses a scriptlet or a list condition it doesn't know. **Never bring in a rule with a date in it** (see `requests()` in `scripts/ubo-build.ts`): uBlock Origin updates itself daily, this copy waits for a merge. The job names any new rule that looks as if it holds a date at the top of its pull request.

## When an ad gets through anyway (2.1.0)
`src/ytnet.ts` looks at the player four times a second, with either script. While YouTube marks an ad on it:
- **Mute** the video, without YouTube hearing of it, so the mute is never saved. Afterwards the sound is as it was.
- **Cover** the picture with a plain panel, "Skipping an ad", below YouTube's own buttons. After 4 seconds it says the ad is playing without sound.
- **Get past it:** jump to the end of the ad's own file; for an ad stitched into the video, ask the player to go to where that ad ends; and press YouTube's Skip button when it shows.

It jumps only in a file that is not the person's video: never seen playing without an ad, 10 minutes at most, and not as long as the video itself. When it can't tell, it only mutes and covers. It never reports an ad as watched, never touches a video that has no ad mark, and does nothing on Premium accounts or while paused.

## Strong mode (experiment, 2.1.0)
`src/strong.ts` takes the ads out of YouTube's answers before the page receives them, so nothing in the page has been changed. It needs Chrome's `debugger` permission, which can read everything in a tab, so it is **only in a build made with `update-strong.cmd`** (`node scripts/build.mjs --strong`) and off until switched on in the side panel. It attaches to www, m and music.youtube.com tabs only, asks Chrome for pages and the five data calls that carry ads, and passes everything else on unread. Limits: the first page in a new tab loads before it can attach (the normal script does that one), Chrome shows a bar while it is on (Cancel there switches it off for good), and it adds about 0.1 to 0.2 seconds to a page.

To go back: double-click `update.cmd`. Test: `npm run build:e2e -- --strong`, then `tests/e2e/strong.spec.ts`.

## What Clearslip's own script does
All of it is in `src/youtube.ts` (runs inside YouTube's own pages) with pure helpers in `src/lib/ytads.ts` and
`src/lib/ytplay.ts`. It stores nothing and sends nothing.

1. **Removes the ad schedule** (`adPlacements`, `adSlots`, `playerAds`, ...) and feed, search, Shorts and masthead ads
   from YouTube's data before the player reads it (since 1.1.0).
2. **Recovers from the "Something went wrong" refusal** (1.4.0). Since late 2026 YouTube answers some players with
   `playabilityStatus: UNPLAYABLE`, "Something went wrong. Please try again later.", a "Learn more" link to help
   answer 3037019, and error code 282054944 in the player. When that arrives (in YouTube's data, or set by the player
   itself, checked once a second on watch and embed pages), Clearslip:
   - switches on the next way of asking for a playback without ads (`VARIANTS` in `src/lib/ytplay.ts`): the client
     screen `CHANNEL`, then two player `params` values;
   - edits YouTube's next `/youtubei/v1/player` request as YouTube serialises it (`JSON.stringify`), on a copy;
   - reloads the video at the same time (`movie_player.loadVideoById`);
   - keeps the way that played for the rest of the tab, and gives up on a video after trying every way (the popup then
     shows "YouTube is blocking playback" with "Pause on YouTube").
   Captchas, age gates and private videos are never touched.
3. **Stops the player's abnormality check**: a callback whose source names `onAbnormalityDetected`, handed to a
   promise, is replaced with a no-op, so the player cannot mark the video unplayable on its own.
4. **Skips the 17-second wait**: a timer of exactly 17000 ms with a native-looking callback runs after 17 ms.

Every hook looks like the browser's own function (name, length, `toString`), and every hook fails open: on any error,
YouTube gets its data unchanged.

## Where the techniques come from
Watching how maintained, public filter lists handle YouTube (uBlock Origin's "Quick fixes" list, read 2026-12-11).
Only the ideas and YouTube's own API values were used for `src/youtube.ts`. uBlock Origin's code is GPL and stays in
`vendor/ubo/`; every line in `src/` is Clearslip's own MIT code. Keep it that way (CLAUDE.md).

## When YouTube breaks it again
YouTube changes this every few weeks. In order:
0. Try the other script (side panel, "YouTube").
1. Look for a waiting "new YouTube rules" pull request and merge it; if there is none, start the job by hand (Actions > Newest rules > Run workflow). Then double-click `update.cmd`. Chrome switches to the new version by itself within a few minutes.
2. Check on real YouTube from your PC: `npm run test:yt` (headless; skips if YouTube shows a captcha).
3. If a new refusal shape appears, compare it with `playability()` in `src/lib/ytplay.ts`; if a new no-ads request
   value appears in public lists, add it to `VARIANTS`. Unit tests: `tests/lib/ytplay.test.ts`,
   `tests/lib/youtube-hooks.test.ts`; stand-in page: `tests/e2e/youtube.spec.ts`.
4. Meanwhile, "Pause on YouTube" in the popup gets videos playing (with ads).

## Known limits
- Neither script is confirmed on real YouTube yet (both were built in a cloud session that cannot open YouTube). First check: Vin's
  Chrome, a few videos, a reload, a Short.
- Reloading drops a playlist's side panel position in some cases; the video itself plays.
- Ads YouTube stitches into the video stream (SSAP) and sponsor segments a creator records can't be removed.
