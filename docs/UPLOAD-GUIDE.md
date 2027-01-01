# Upload Clearslip 1.3.0 to the Chrome Web Store (step by step)

> **History, not a guide.** Clearslip left the Chrome Web Store for good (Vin's decision, 11 Dec 2026) and may never go back to any store: its YouTube part breaks YouTube's terms. Nothing here is kept up to date.

## Quick version (5 minutes)
Clearslip was already tested headless on real sites and real YouTube, so the hand test in part 2 is optional.
1. Open https://chrome.google.com/webstore/devconsole and click **Clearslip**.
2. If it says **Pending review**, click **Cancel review**.
3. **Package** → **Upload new package** → pick `extension.zip` (on this PC: `C:\Coding Projects\clearslip\extension.zip`, or download it from the release page below).
4. **Privacy practices**: if an `activeTab` box is still shown, clear it. Remote code: **No**. Save draft.
5. **Submit for review**. Leave skip-review unticked. Done; the store emails you.

The full version follows. About 20 minutes. Do the steps in order. Each step says what you should see.

## 1. Get the package
1. Open https://github.com/vincentwesley/clearslip/releases/tag/v1.3.0
2. Under **Assets**, click `extension.zip` to download it. Keep the zip as it is (the store wants the zip).
3. Also unzip a copy into a new folder, for example `Downloads\clearslip-1.3.0`. You test with that folder.

## 2. Test it in your own Chrome (10 minutes)
1. Go to `chrome://extensions`.
2. Turn off the Clearslip you installed from the store (its blue switch), so the two don't mix.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `clearslip-1.3.0` folder (the one that contains `manifest.json`).
   - You should see "Clearslip 1.3.0" with no red "Errors" button.
5. Pin it: puzzle-piece icon in the toolbar, then the pin next to Clearslip.
6. Check these six things:
   - [ ] **News site:** open https://www.channelnewsasia.com. Click the Clearslip icon. You should see a number of blocked requests and a list of hosts.
   - [ ] **YouTube video:** open a popular music video and play it 3 times (reload in between). No ad plays and no "Ad blockers are not allowed" box appears.
   - [ ] **Shorts:** open https://www.youtube.com/shorts and swipe through about 10. No sponsored Short.
   - [ ] **Pause:** on any news site, click the icon, then **Pause on this site**. The page reloads and ads come back. Click it again to turn Clearslip back on.
   - [ ] **Hide something:** click the icon, then **Hide something on this page**, click a box on the page, then **Hide**. It disappears. Open **Full receipt**, then **Show again** to undo.
   - [ ] **Report a problem:** click it. A GitHub "New issue" page opens with details filled in. Close it without submitting.
7. If all six pass: on `chrome://extensions`, **Remove** the unpacked Clearslip and switch the store Clearslip back on.
   If something fails: stop here and tell Claude what you saw (a screenshot helps).

## 3. Open the developer dashboard
1. Go to https://chrome.google.com/webstore/devconsole and sign in with the account that owns Clearslip.
2. Click **Clearslip** in the list of items.

## 4. If an older version is still waiting for review
- At the top of the item page, if you see **Pending review** (for example 1.2.0): click **Cancel review** (or "Cancel submission"). Confirm.
- The store keeps only one submission at a time; 1.3.0 contains everything in 1.2.0.
- If the status is **Published** (1.0.1 or 1.2.0), skip this step.

## 5. Upload the new package
1. In the left menu, click **Package**.
2. Click **Upload new package**.
3. Choose the downloaded `extension.zip` (not the unzipped folder).
4. You should see version **1.3.0** under the package. If it says the version must be higher, the store already has 1.3.0 or newer; tell Claude.

## 6. Store listing
1. Left menu: **Store listing**.
2. **Description:** replace it with the text under "Detailed description" in `docs/STORE-LISTING.md` (https://github.com/vincentwesley/clearslip/blob/main/docs/STORE-LISTING.md). Copy from the GitHub page so the line breaks stay.
3. The summary line comes from the package automatically: "Blocks ads, trackers and YouTube ads, and shows you what it blocked."
4. Category: **Privacy & Security** (should already be set).
5. Screenshots and promo tile: no change needed (the popup looks the same as 1.2.0). Only if the dashboard shows none: upload `docs/store/1-popup.png`, `docs/store/2-receipt.png` and the small promo tile `docs/store/promo-440x280.png`.
6. Click **Save draft**.

## 7. Privacy practices
1. Left menu: **Privacy practices** (or "Privacy").
2. **Single purpose:** `Blocks ads and trackers on web pages, including YouTube video ads.`
3. **Permission justification:** the dashboard shows one box per permission. The new package no longer asks for `activeTab`, so that box should be gone. If it is still there, leave it empty. Paste into each box:
   - **declarativeNetRequest:** `Blocks ad and tracker requests with the bundled rules, answers a few blocked ad scripts with small bundled stand-in files so pages keep working, and applies the per-site pause.`
   - **declarativeNetRequestFeedback:** `Lets the popup read which rules matched on the current tab so it can show what was blocked.`
   - **storage:** `Remembers the sites you paused Clearslip on, your hide rules and the active ruleset mode, on your device only; keeps the in-memory privacy receipt.`
   - **sidePanel:** `Opens the privacy receipt and credits in Chrome's side panel.`
   - **scripting:** `Injects the cosmetic stylesheet that hides leftover ad boxes and your hide rules, the element picker, which runs only after you click "Hide something on this page", and, on YouTube only, a script that removes ads from YouTube's page and player data before they are shown.`
   - **webRequest:** `Observe-only; lists the requests Clearslip blocked on the page for the privacy receipt. Clearslip does not change, delay or send anything with it.`
   - **Host permission:** `Ad boxes and trackers can be on any site, so Clearslip must add its hiding stylesheet and block requests on every site you visit, and run its ad-removal script on YouTube; it sends nothing anywhere.`
4. **Are you using remote code?** Choose **No, I am not using remote code**.
5. **Data usage:** leave every data type unticked (Clearslip collects none). Tick the three certification boxes (no selling, no unrelated use, no creditworthiness use).
6. **Privacy policy URL:** `https://github.com/vincentwesley/clearslip/blob/main/docs/PRIVACY.md`
7. Click **Save draft**.

## 8. Submit
1. Click **Submit for review** (top right).
2. In the dialog:
   - Do **not** tick "skip review" / "Request expedited review". This release changes code, so it needs a normal review. The box may be greyed out anyway.
   - Keep **Publish automatically after review** (or "Defer publishing" off).
3. Click **Submit**. The status changes to **Pending review**. Reviews usually take a few hours to 3 days. The store emails you.

## 9. If it is rejected
The email names a violation. Reply plan:
| Email says | Meaning | What to do |
|---|---|---|
| Purple Potassium | A permission looks unused | Paste the justification from step 7 again and appeal; every permission is used (see the README "Permissions" section). |
| Yellow Magnesium | "Doesn't work as described" | Tell Claude which part; usually a reviewer's site. Appeal with the steps from part 2. |
| Yellow Argon | Keyword stuffing | Remove any list of site names you added to the description. |
| Red Titanium | Obfuscated code | Appeal: code is minified only, the full source is public at the GitHub link. |
| Blue Argon | Remote code | Appeal: no remote code; rules and scripts are all inside the package. |
| Anything else | | Forward the email text to Claude. |
Appeals go through the link in the rejection email (One Stop Support).

## 10. After it is live
1. In the dashboard the status shows **Published** and version **1.3.0**.
2. In Chrome, `chrome://extensions` → Developer mode on → **Update** forces the update (or wait up to a few hours).
3. One-time check (known gap 1): open any news site, click the Clearslip icon, then **Full receipt**. The side panel should list blocked hosts. If it is empty while the popup shows a number, tell Claude.

## 11. Optional: Microsoft Edge Add-ons
1. https://partner.microsoft.com/dashboard/microsoftedge/overview → **Create new extension** (first time) or open Clearslip → **Update**.
2. Upload the same `extension.zip`.
3. Reuse the description, screenshots and privacy policy URL from above. Submit.

## Later: monthly filter-list refresh (fast review)
Claude does steps 1 to 5 of `docs/RELEASING.md` ("Filter list refresh"), then you upload as in steps 3, 5 and 8 above. In step 8, tick **skip review**: it qualifies when only the rule files changed and `rulesets/transforms.json` did not. Don't edit the store listing in the same submission.
