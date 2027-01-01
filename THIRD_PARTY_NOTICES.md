# Third-party notices

List every third-party asset (code, fonts, images, icons, datasets) with author, licence and source.

Bundled fonts (`fonts/`), all under the SIL Open Font License 1.1, full text in `fonts/OFL.txt`:
- Space Grotesk
- Inter
- Silkscreen
- JetBrains Mono

Filter lists (`lists/`): EasyList and EasyPrivacy by The EasyList authors, CC BY-SA 3.0 or GPL-3.0, https://easylist.to/ (the generated rulesets also hold uBlock Origin's lists, so they are GPL-3.0). `lists/clearslip-sg.txt` is Clearslip's own list, MIT, not third-party. `static/surrogates/*` (redirect stand-ins) are Clearslip's own MIT code written from scratch, not derived from uBlock Origin, AdGuard or eyeo.

**uBlock Origin** (`vendor/ubo/`, built into `dist/ubo/`), (C) Raymond Hill and the uBlock Origin contributors, **GPL-3.0**, full text in `vendor/ubo/LICENSE`:
- `vendor/ubo/uBlock/`: the scriptlets and the two parsers they are read with, copied unchanged from https://github.com/gorhill/uBlock
- `vendor/ubo/uBlock/src/web_accessible_resources/`: the stand-in files its lists answer with instead of an ad script (the build adds one line, `//# sourceURL`, to the end of each script)
- `vendor/ubo/lists/`: its filter lists, whole and unchanged, from https://github.com/uBlockOrigin/uAssets. One of them, `easylist-cookies.txt`, is EasyList's cookie list, by The EasyList authors, CC BY-SA 3.0 or GPL-3.0
- `vendor/ubo/youtube.txt`: the lines about YouTube from the filter lists at https://github.com/uBlockOrigin/uAssets, unchanged, each group marked with the file and line it came from
- `vendor/ubo/SOURCES.json` names the exact commits. The build puts the scriptlets into files with the sites they are for and shortens them; `scripts/ubo-build.ts` is the script that does it. How the licences fit together: `NOTICE.md`.
