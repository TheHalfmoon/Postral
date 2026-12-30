# P17 · Postral Draft · PARTIAL

Private Windows x64 work, 30 December 2026. Mandate sections 16, 24, 26 and 35. The earlier extension remains unchanged. This separate popup handles manual text entry, preview and deliberate JSON export only.

| Work | Implementation | Check |
|---|---|---|
| Compose and preview | extensions/local-draft/popup.html, popup.js, popup.css | English and Arabic, inert markup, RTL, invalid brand, blank and over-limit bodies |
| Offline packaging | manifest.json and build.py | Seven allowlisted files, no permissions, deny network connections in extension CSP, repeatable archive |
| Local handoff | test.cjs | Browser API substitutes, temporary SQLite, real CLI creation and idempotent retry |

Reproduce using [the build and test instructions](../../extensions/local-draft/README.md). Node v24.19.0 and jsdom 22.1.0 exercised the built JS. Both builds returned identical ZIP bytes. Tests exited zero and removed the temporary fixture.

```text
D:/Postral-work/Postral-Draft.zip 119695 bytes
SHA256 da344dc28033bcc1ed0b93c6295716ed098b644095a8646a0fd08cca6fbb09e5
D:/Postral-work/target/debug/postral.exe
SHA256 163e880420ad71945949e360310a447cecb7a6843a3792d7337f096b158e9ddf
PASS manifest, initial state, validation, X URL and weighted limits, Threads Unicode, inert preview, Arabic RTL, clipboard failure, Blob export, native draft import and retry
```

The separate browser.cjs test loaded the unpacked extension in a disposable Playwright Chromium 153 profile offline, opened the popup URL, switched language and platform, and parsed the actual downloaded file. The first visual check caught mixed-direction punctuation. The preview now determines direction per paragraph. The rerun passed. See [English light](english.png) and [Arabic dark](arabic.png).

Opening the toolbar popup itself, actual clipboard behavior, provider acceptance, independent security review, parity and distribution remain unverified. No active social account was used. Disable or remove the extension to revert. Existing exports and imported records are separate.
