# Legal notes

Written 2026-12-24 by Claude for Vin, from published texts. **Not legal advice**, and no lawyer has read it. If anyone ever makes a claim, or money comes into it, ask a Singapore lawyer first.

How sure each point is: **Clear** = the text says so. **Unclear** = the text could be read either way and we found no ruling. Singapore's official statute site couldn't be opened from here for the Copyright Act, so those sections were read on LawPlayer, which copies the official text; the official version is at https://sso.agc.gov.sg/Act/CA2021.

## In short
| Question | Answer | How sure |
|---|---|---|
| Does blocking YouTube's ads break YouTube's terms? | **Yes** | Clear |
| Can YouTube act on the account? | Yes, up to suspension | Clear |
| Is using an ad blocker against the law in Singapore? | We found no law that says so and no case about it | Unclear, because untested |
| Is asking YouTube for a video again after it refused one "getting around an access control"? | It could be argued. We found no ruling on it | **Unclear: the weakest point in the plan** |
| Could it be a crime in Singapore? | That offence also needs "a commercial advantage or private financial gain". Clearslip must never earn or take money | Clear on the wording |
| Does a private repo make the question go away? | No. Giving a tool to friends can count too. It makes the exposure much smaller, which is why Vin chose private on 24 Dec | Clear on the wording |

## Breaking terms is not breaking the law
YouTube's terms are a contract. They say not to "circumvent, disable, fraudulently engage with, or otherwise interfere with any part of the Service", and allow YouTube to suspend an account for material or repeated breach. Its help page says blocking ads breaks those terms. So this part is not a grey area: Clearslip on YouTube breaks the terms, and every friend is told that before installing. What usually follows is refused playback; the worst case in the terms is losing the Google account's access. We found no report of a ban for ad blocking, which proves nothing. The terms are under California law, with claims heard there.
Sources: https://www.youtube.com/terms (15 Dec 2023 version), https://support.google.com/youtube/answer/14129599

## Singapore
**Getting around technical protections (Copyright Act 2021, sections 422 to 439).**
- An "access control measure" is technology that, in normal operation, "effectively controls access to a protected copy" (s 423). To circumvent includes to avoid or bypass (s 422). Doing it knowingly without the rights owner's authority is an infringement (s 425).
- Dealing in a tool made mainly for that is a separate infringement (s 426). "Deal" covers making, distributing, offering to the public and **providing** (s 422), so handing it to friends counts as much as publishing it, if the tool is such a tool at all.
- What someone could claim: an order to stop, and damages or a fixed sum of up to $20,000 in total. For dealing, no damages if it is shown not to have been wilful (s 438). The court looks at whether it was commercial and how much harm it did.
- It is a crime only when done wilfully **and** for commercial advantage or private financial gain (s 439).

How that reads on each part of Clearslip:
| Part | Our reading |
|---|---|
| Blocking ad and tracker addresses, hiding ad boxes, removing ads from data the browser already received, skipping or muting an ad | The video or article was already handed over. Nothing controls access to it, so these sections shouldn't apply. No ruling found |
| Asking for a video in a form that carries no ads, above all after YouTube refused it | **Unclear.** For: a refusal does control access. Against: the video is free to anyone, with no lock or key, and the forms asked for are ones YouTube's servers answer. uBlock Origin does this in the open |
| Ad-block walls on other sites | Same question, smaller. Free pages only |
| Paywalls, sign-in, age checks, Premium, copy protection, downloads | Clearly closer to an access control, so never built |

**Computer misuse (Computer Misuse Act 1993, sections 3 and 5).** It covers access to, or changes on, a computer without consent of the person entitled to give it. Clearslip runs on the owner's PC with their consent and changes only what that PC shows. It logs in to nothing and breaks into nothing. The parts that matter in practice: friends install it knowingly, the updater does only what the installer said, and nobody puts it on a PC that isn't theirs, a work or school one included.

**Personal data (PDPA).** The duties don't apply to an "individual acting in a personal or domestic capacity" (s 4(1)). Clearslip collects nothing anyway. The download host sees IP addresses, as every website does; we keep no log of our own.

**Trade marks (Trade Marks Act, sections 27 and 28).** Infringement needs use "in the course of trade", which this isn't. Even so: say "works on YouTube" in plain words, use no logos or look-alike names, and don't suggest YouTube, Google or uBlock Origin is behind it.

Sources: https://lawplayer.com/sg/article/CA2021/422 (and /423, /425, /426, /438, /439), https://lawplayer.com/sg/article/CMA1993/3 (and /5), https://sso.agc.gov.sg/Act/PDPA2012?WholeDoc=1, https://www.wipo.int/wipolex/en/text/485797 (2018 version)

## Other places, in general terms
Friends elsewhere are under their own law too.
- **Germany.** Earlier courts let ad blockers be. On 31 July 2025 the top civil court (I ZR 131/23) sent Axel Springer's copyright claim against Adblock Plus back to Hamburg to look again at whether changing a page's **program code** in the browser is a copyright matter. We found no later ruling. The case is against the maker, not users. This is why Clearslip doesn't rewrite YouTube's program files.
- **United States.** A district court held in 2022 (Yout v. RIAA) that YouTube has "some sort of access control", in a case about **downloading**. The appeal was still open in the latest report we found (October 2025). No ruling found that applies this to ad blocking. In 2017 a company had one line removed from EasyList on GitHub with a complaint of this kind, without a court.
- **Elsewhere in the EU, the UK and Australia.** Similar rules on getting around protections exist. Not checked country by country.

Sources: https://www.lubbergerlehment.com/en/werbeblocker-iv-ruling-by-the-bgh-a-milestone-for-the-protection-of-online-media-and-browser-software/, https://www.courtlistener.com/opinion/9631682/yout-llc-v-recording-industry-association-of-america-inc/, https://torrentfreak.com/suno-udio-wade-into-youtube-ripper-circumvention-lawsuit-appeal-251008/, https://www.devever.net/~hl/dmca-adblock

## What the licences ask when friends get a build
| Material | Duty |
|---|---|
| uBlock Origin code and lists (GPLv3) | Vin may use it privately with no conditions. Giving a friend a copy is "conveying": the build is GPLv3, comes with the licence text and credits, and its exact source is offered from the same place at no charge. We put a source zip beside every download. Friends may pass it on, and we can't forbid that |
| EasyList, EasyPrivacy (GPLv3 or CC BY-SA 3.0) | Credit "The EasyList authors (https://easylist.to/)" and the licence |
| Fonts (OFL) | Keep `OFL.txt` in the build |
| Clearslip's own code (MIT) | Stays MIT by itself, and may be part of a GPLv3 build |
| Vin's Atelier logo | All rights reserved, so it must be easy to separate from the GPL parts. Checked in 2.0: it and the character art only decorate the credits, and `node scripts/build.mjs --no-artwork` builds a copy without them (`NOTICE.md`) |

Fix packs are builds too: each one names the source it was made from.

## Rules this sets for the build
1. Never money: no price, donation, affiliate link or sponsor.
2. Private repo, unlisted download link. Never promoted, no store, no project page, no case study.
3. Never paywalls, sign-in, age checks, Premium, copy protection or downloads.
4. Change data that lists ads, never YouTube's program files.
5. Never fake an ad view or click.
6. Asking again after a refusal has its own switch, separate from the rest.
7. The installer tells people about YouTube's terms and what the updater does, before it does anything.
8. Only on a PC of the person installing it.
9. A source zip and the credits go with every build.
10. If anyone asks for it to come down, it comes down first.
