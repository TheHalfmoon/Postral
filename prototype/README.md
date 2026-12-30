# Postral Studio prototype

Open `index.html` in a recent desktop Edge browser. Its scripts, favicon, illustration, styles, and counter are embedded. No network, installation, credentials or real posting are required. Keep the page open to simulate due runs. The browser evaluates due posts on snapshots, normally every five seconds when due while the workspace is open. A delay over 900 seconds is marked missed. A sleeping or powered-off computer cannot publish. Use synthetic content only. File URL storage depends on browser policy, may change if the file moves, and is unencrypted.

Create a brand and open **New post**. Choose X or Threads, check the character allowance and save. Open the draft to edit or approve, then choose a future time in Riyadh or UTC. Calendar entries open the reviewed version and its target. Cancel scheduled runs there. Use **Add brand** to start a separate queue, then **All brands** to compare them. Duplicate a post to start a new draft. Switch language or theme from the header. Save drafts explicitly before closing the editor.

When the Tauri global exists, the app sends `dispatch({request})` over its core bridge. The native scheduler owns time and state. Browser post storage is separate. Theme, language, zone and selected brand preferences use local storage. Tests simulate bridge availability and rejection only. This experiment does not establish native behavior, authorization, multi-user isolation or provider acceptance. Browser brand separation is a UI filter within one local database. X uses a 280 weighted limit and Threads uses 500 code points for these test targets. Human Arabic editorial review and native assistive technology testing remain required.

## Rebuild on Windows

Run in `D:\Postral\prototype` with Node 24, Edge and Playwright 1.58.2 available as `D:\Postral-work\node_modules\playwright`. Keep install outputs in a separate scratch folder. The vendored lockfile records the tooling as well as runtime packages.

```powershell
rtk proxy node -e "const fs=require('fs'),dir='D:/Postral-work/ui';fs.mkdirSync(dir,{recursive:true});for(const f of ['package.json','package-lock.json'])fs.copyFileSync(f,dir+'/'+f)"
rtk proxy npm ci --prefix D:/Postral-work/ui --cache D:/npm-cache --no-fund --no-audit
rtk proxy node verify.cjs
rtk proxy node D:/Postral-work/ui/node_modules/typescript/bin/tsc --strict --noEmit --skipLibCheck --target es2021 studio.ts
rtk proxy node build.cjs
rtk proxy node journey.cjs
```

Set `POSTRAL_UI_DEPS` to move the scratch folder and `POSTRAL_BROWSER` to select another installed Chromium channel. The test runner saves screenshots and an axe report in the scratch folder under `screens`. Axe covers selected WCAG 2.0 and 2.1 A/AA rules for the sampled screens only.

## Provenance

`count.length.ts` copies `libraries/helpers/src/utils/count.length.ts` byte-for-byte from gitroomhq/postiz-app revision `fac8de3eda2c79babfba1e962f0e4730479120e7` under the root AGPL license. The verification script checks this file against the source path supplied as the first argument or the baseline in `D:\Postral-upstream-231`. Preserve the repository license and corresponding source. Bundled library notices appear in `NOTICES.txt`. The twitter-text package currently pulls deprecated core-js 2.6.12. Review compatibility and replacement options before release. The logo, illustration, TypeScript workspace and CSS were created for this planning exercise.
