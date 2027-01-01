# Clearslip privacy policy

Date: 2027-01-02. Applies to Clearslip 2.5.0: the Chrome extension and the updater beside it.

## Summary
Clearslip collects no personal data and sends nothing about you: no analytics, no accounts, no identifier. The extension makes no network requests of its own. Its updater downloads new versions from GitHub and the tools to build them from npm. Nothing is sold or shared.

## What Clearslip stores, and where
- **On this device, in `chrome.storage.local`:** the sites you paused Clearslip on, the "hide something" rules you created (a CSS selector per site), which ruleset mode is active, which YouTube script you chose and whether it may ask again, the two "Also hide" switches, and the id of the last build Clearslip switched to. It stays until you remove the rule or pause, or uninstall Clearslip.
- **In memory only, in `chrome.storage.session`:** the privacy receipt shown in the popup and side panel. Per open tab, it lists the hosts of requests Clearslip blocked, the request types, the filter rules that blocked them, and up to five URL paths per host with the query string removed. Capped in size. It is never written to disk, is cleared when you close the tab or the browser, and is not recorded for sites you paused Clearslip on. If you allow Clearslip in incognito windows, the receipt is not recorded for incognito tabs either, and "hide something" rules cannot be created there. Pausing Clearslip on a site from an incognito window is your explicit choice and is remembered like any other pause, so that site's name is stored on this device until you turn Clearslip back on there.
- **In memory only, inside Chrome:** the names of up to 30 sites you opened that the lists have page scripts for, so the scripts are ready when you open the site again. Chrome forgets them when it closes. Sites opened in incognito windows are not kept at all.
- **In the extension's own `localStorage`:** your light or dark theme choice.

## What Clearslip reads
Clearslip sees the address of blocked requests so it can count them and show them to you. It reads the address of the current tab to show the site name and to apply per-site pause and hide rules. It does not read page content (other than the YouTube ad data described below, and, only on sites that have text-matching element-hiding rules in the bundled lists, the text of page elements, checked locally against those rules and never stored or sent), browsing history, form data or cookies. To close the empty boxes ads leave behind, it looks at the names, sizes and text of page elements, on the page itself, and keeps nothing. For the "hide something" rules you saved, Clearslip counts how many page elements match each rule. This is a local, read-only check; it changes nothing on the page and sends nothing anywhere. The element picker runs on a page only after you click "Hide something on this page". On sites uBlock Origin's lists have page scripts for, those scripts run inside the page to stop pop-ups and ad-block walls, and, if you switched cookie notices on, to answer them: that can click a button or save the site's own cookie for your choice, usually "no", on that site. They keep nothing and send nothing to anyone. On YouTube, a small script inside the page removes ads from YouTube's page and video player data before they are shown; it works locally only, keeps nothing and sends nothing. When YouTube refuses a video, that script can ask YouTube for the same video again in a form without ads; only YouTube gets that request, as it would when you press play, and the side panel has a switch for it.

## Export and import
"Export settings" writes your paused sites and "hide something" rules to a file, `clearslip-settings.json`, in your downloads folder. The file names those sites, so keep it to yourself and delete it once you have imported it. "Import settings" reads the file you pick. Both happen on your PC; nothing is uploaded.

## Report a problem
The popup has a "Report a problem" button. It does something only when you click it: it copies a short text to your clipboard (Clearslip's version, ruleset mode, whether it is paused on the site, your browser's name and version, the site's host name without any path, how many requests were blocked on the page and, on YouTube, whether the video plays, shows an ad or was refused, which YouTube script runs and how old its rules are). It never holds the page's address, the video or your account. Nothing is sent: you read the text and decide whether to send it to Vin.

## Network
The extension makes no network requests of its own. Its filter lists (EasyList, EasyPrivacy, uBlock Origin's, a small one of Clearslip's own) are part of each version.

**`update.cmd`** asks GitHub for the newest files of Clearslip's repository (`git fetch`) and, when there is something to build, npm's registry for the build tools named in `package-lock.json`. GitHub and npm see your IP address, as with any download, and GitHub knows you are signed in once the repository is private. Nothing about your browsing is in those requests. It runs when you double-click it and, only if you said yes, once a day; `update.cmd daily-off` stops that. What it has to remember (the result of the last daily check, where Node is) is in `.local\` in Clearslip's folder, on your PC only.

The installer from the zip (`docs/INSTALLER.md`) has an updater of its own, for a PC without developer tools. It makes at most two requests each time it runs, both to the one address in `setup/download.json`: a small file with the newest version number and, when that is newer than yours, `Clearslip.zip`. It sends no cookies, no version, no name and no identifier. As with any download, the host (Cloudflare) sees your IP address and the time. Vin keeps no record of who downloads what. That one runs when you double-click `Update Clearslip.cmd` and, only if you said yes when installing, once a day. "Uninstall Clearslip.cmd" stops it, and so does saying no when you run "Install Clearslip.cmd" again.

## Sharing
Nothing is collected, so nothing is sold, shared, transferred or used for advertising, creditworthiness or any purpose unrelated to blocking ads and trackers.

## Your control
Removing Clearslip in Chrome deletes everything it stored there, and "Uninstall Clearslip.cmd" deletes its files from the PC. Individual hide rules can be removed in the side panel ("Hidden by you on this site").

## Contact
Vin, Vin's Atelier: https://vwesley.dev
