# Notice

Clearslip is by Vincent Wesley (Vin, Vin's Atelier). It is made of parts under different licences:

| Part | Licence |
|---|---|
| Clearslip's own code, CSS, workflows and docs (everything outside the folders below) | MIT, see `LICENSE` |
| `vendor/ubo/` and what the build makes from it (`dist/ubo/`): uBlock Origin's filter lists, page scripts and stand-in files, (C) Raymond Hill and the uBlock Origin contributors | GPL-3.0, see `vendor/ubo/LICENSE` |
| `lists/easylist.txt`, `lists/easyprivacy.txt` and `vendor/ubo/lists/easylist-cookies.txt`, by The EasyList authors (https://easylist.to/) | CC BY-SA 3.0 or GPL-3.0, whichever you prefer (https://easylist.to/pages/licence.html), see `lists/LICENSE` |
| The rulesets the build makes from all lists together (`dist/rulesets/`) | GPL-3.0, because uBlock Origin's lists are in them |
| Fonts in `src/fonts/` | SIL Open Font License 1.1, see `src/fonts/OFL.txt` |
| The Vin's Atelier logo (designed by Portus Workstation, @portus_workstation / @wason25_pz on Instagram) and the character art `static/creator.webp` | All rights reserved. Not covered by any licence here |

**A built Clearslip includes the uBlock Origin part, so as a whole it is under GPL-3.0:** whoever gets a copy may use, change and pass it on under that licence, and its complete source (`Clearslip-source.zip`) is offered from the same place as the download, at no charge. There is no warranty.

**The logo and the character art** only decorate the credits at the bottom of the side panel. Clearslip works the same without them: `node scripts/build.mjs --no-artwork` builds a copy that has neither. Use that to pass on a changed version.

uBlock Origin's authors have nothing to do with Clearslip and don't endorse it. Please don't report Clearslip's problems to them.
