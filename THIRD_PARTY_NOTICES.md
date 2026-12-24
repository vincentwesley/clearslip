# Third-party notices

List every third-party asset (code, fonts, images, icons, datasets) with author, licence and source.

Bundled fonts (`fonts/`), all under the SIL Open Font License 1.1, full text in `fonts/OFL.txt`:
- Space Grotesk
- Inter
- Silkscreen
- JetBrains Mono

Filter lists (`lists/`): EasyList and EasyPrivacy by The EasyList authors, CC BY-SA 3.0, https://easylist.to/ (generated rulesets are derived data under the same licence). `lists/clearslip-sg.txt` is Clearslip's own list, MIT, not third-party. `static/surrogates/*` (redirect stand-ins) are Clearslip's own MIT code written from scratch, not derived from uBlock Origin, AdGuard or eyeo.

**uBlock Origin** (`vendor/ubo/`, built into `dist/ubo/`), (C) Raymond Hill and the uBlock Origin contributors, **GPL-3.0**, full text in `vendor/ubo/LICENSE`:
- `vendor/ubo/uBlock/`: the scriptlets and the two parsers they are read with, copied unchanged from https://github.com/gorhill/uBlock
- `vendor/ubo/youtube.txt`: the lines about YouTube from the filter lists at https://github.com/uBlockOrigin/uAssets, unchanged, each group marked with the file and line it came from
- `vendor/ubo/SOURCES.json` names the exact commits. The build puts the scriptlets YouTube needs into five files and shortens them; `scripts/ubo-build.ts` is the script that does it. How the licences fit together: `NOTICE.md`.
