# Postral Draft

Private offline Chrome MV3 popup for preparing a text draft. The popup keeps the working copy in memory. Losing focus closes it and discards the draft. Prepare the brand ID and text before opening it. The popup never reads the current page.

## Try it

1. Extract the ZIP into a new local directory. Under Chrome's Manage extensions, turn on developer mode and choose Load unpacked. Select the directory containing manifest.json.
2. Find an existing brand ID using the Postral CLI snapshot for your profile. Open Postral Draft from the toolbar, enter the ID and select X or Threads. Type or paste the post. Switch between English and Arabic with the header button.
3. Check the preview and count. X uses the shared weighted counter up to 280. Threads allows 500 Unicode code points. The CLI checks the brand and uses an approximate X validator, so it may reject an export.
4. Choose Copy JSON or Download JSON. Clipboard writes depend on browser support. Files and clipboard data may remain accessible to other applications or be synced by your device. Clear sensitive data when finished.
5. Review the JSON and confirm the operation is `draft`, the account and brand are correct, and the body matches. Only import your own trusted export. The owner CLI can accept other operations. Use the existing profile path and your downloaded file in PowerShell 7.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding UTF8 -LiteralPath '.\\postral-ID.json' | & '.\\postral.exe' --db '.\\profile.db' json
```

Retry the same file to avoid duplicate drafts. Edits after export get a new ID. No automatic import, scheduling or publishing occurs. Remove the extension in Manage extensions to uninstall. Removing it leaves exported files and any imported records intact.

## Import in the Cloud planner

Choose a single Threads or X destination in an empty editor and expand **Import from Postral Draft**. Copy the brand ID from there before opening the popup. Export a plain text draft for that exact brand and platform. Select the file in the planner, check the preview and choose **Use text in editor**. Importing the text leaves the time, channel selection, save and approval under your control. The popup needs no host permission, account token or access to the current tab. The planner rejects unsupported fields, markup, malformed exports and files over 16 KiB. Changing the destination discards any pending preview.

## Reproduce

Use a frozen repository install with jsdom 22.1.0, Node 24, Python 3 and the native CLI. The build uses the dependency directory created from the prototype lockfile with esbuild 0.27.3 and twitter-text 3.1.0. Set POSTRAL_UI_DEPS to its parent directory containing node_modules. The default is prototype. Run from the repository root.

```powershell
rtk proxy python extensions/local-draft/build.py .postral-work/Postral-Draft.zip
rtk proxy node extensions/local-draft/test.cjs .postral-work/target/debug/postral.exe
rtk proxy node extensions/local-draft/browser.cjs
```

The optional browser test uses the local Playwright installation specified in POSTRAL_PLAYWRIGHT and its own temporary browser profile. It expects Chromium 1243 in the Windows Playwright cache or an explicit path to a compatible Chromium executable as its first argument.

The unpacked extension is in `extensions/local-draft/dist`. The ZIP includes the bundled shared counter, original SVG and native PNG, and prototype notices. Only the seven runtime files are packaged. No background worker, site access, content scripts, network requests or extension permissions are used.
