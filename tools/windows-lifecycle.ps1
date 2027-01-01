# Disposable GitHub-hosted runner only. Leave the test profile to runner teardown.
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:POSTRAL_RUNNER_TYPE -ne 'github-hosted' -or
    $env:GITHUB_REPOSITORY -ne 'TheHalfmoon/Postral' -or $env:GITHUB_REF -ne 'refs/heads/main') {
    throw 'Expected the official disposable Windows job'
}
$install = Join-Path $env:LOCALAPPDATA 'Programs\Postral Studio'
$profileRoot = Join-Path $env:LOCALAPPDATA 'Postral'
$db = Join-Path $profileRoot 'postral.db'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Postral Studio.lnk'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PostralStudio'
foreach ($item in $install,$profileRoot,$link,$key) {
    if (Test-Path -LiteralPath $item) { throw 'Expected a clean profile' }
}
$compiler = Join-Path $env:POSTRAL_PACKAGE_DIR 'nsis-3.11\makensis.exe'
$baseline = Join-Path $env:POSTRAL_PACKAGE_DIR 'baseline.exe'
$version = (Get-Content -Raw native/tauri.conf.json | ConvertFrom-Json).version
$current = Join-Path $env:POSTRAL_PACKAGE_DIR "Postral-$version-x64-setup.exe"
$binary = (Resolve-Path 'target/debug/postral-desktop.exe').Path
$installed = Join-Path $install 'postral-desktop.exe'
$remove = Join-Path $install 'Uninstall.exe'
# Exercise a lower package version using the same unsigned payload.
& $compiler /V2 /INPUTCHARSET UTF8 "/DEXE=$binary" "/DOUT=$baseline" /DVERSION=0.0.0 tools/desktop.nsi
if ($LASTEXITCODE) { throw 'Baseline packaging failed' }
function Invoke-StudioSetup([string]$File) {
    $proc = Start-Process -FilePath $File -ArgumentList '/S' -PassThru -WindowStyle Hidden
    if (!$proc.WaitForExit(90000) -or $proc.ExitCode -ne 0) { throw 'Setup failed or exceeded its deadline' }
}
function Assert-StudioVersion([string]$Expected) {
    $entry = Get-ItemProperty -LiteralPath $key
    if ($entry.DisplayVersion -ne $Expected -or $entry.UninstallString -ne ('"' + $remove + '"') -or
        !(Test-Path -LiteralPath $remove)) { throw 'Incorrect registration' }
    $target = (New-Object -ComObject WScript.Shell).CreateShortcut($link).TargetPath
    if ($target -ne $installed) { throw 'Wrong shortcut target' }
    foreach ($pair in @(@($installed,$binary),@("$install\LICENSE.txt",'LICENSE'),
                        @("$install\Studio-NOTICES.txt",'prototype/NOTICES.txt'))) {
        if ((Get-FileHash -LiteralPath $pair[0]).Hash -ne (Get-FileHash -LiteralPath $pair[1]).Hash) {
            throw 'Installed bytes differ'
        }
    }
}
Invoke-StudioSetup $baseline
Assert-StudioVersion '0.0.0'
$brand = '{"op":"brand","name":"Installer fixture"}' | & ./target/debug/postral.exe json | ConvertFrom-Json
if ($LASTEXITCODE -or !$brand.id) { throw 'Unable to seed disposable profile' }
$draft = @{op='draft';brand=$brand.id;id='upgrade-fixture';account='x';body='Retained through setup'}
$draft | ConvertTo-Json -Compress | & ./target/debug/postral.exe json | Out-Null
if ($LASTEXITCODE) { throw 'Unable to persist installer fixture' }
$before = (Get-FileHash -LiteralPath $db).Hash
Invoke-StudioSetup $current
Assert-StudioVersion $version
if ((Get-FileHash -LiteralPath $db).Hash -ne $before) { throw 'Upgrade changed the profile' }
Write-Output 'PASS per-user install and version upgrade, registration, shortcut and file hashes'
# Drive the installed binary in a separate synthetic profile. The existing
# runner binds CDP to loopback and follows both WebView2 instances to exit.
# Keep the default profile untouched for the byte-for-byte uninstall check.
$harness = Join-Path $env:RUNNER_TEMP 'postral-desktop-harness'
& npm.cmd install --prefix $harness --ignore-scripts --no-fund --no-audit playwright-core@1.58.2
if ($LASTEXITCODE) { throw 'Unable to prepare the installed application check' }
$env:POSTRAL_PLAYWRIGHT = Join-Path $harness 'node_modules/playwright-core'
$env:POSTRAL_QA_REPORT = 'continuation'
# Run the browser profile under per-user app data, outside the source tree.
$env:POSTRAL_PACKAGE_DIR = Join-Path $profileRoot 'qa-profiles'
& node tools/desktop-check.cjs $installed
if ($LASTEXITCODE) { throw 'Installed WebView2 application failed restart qualification' }
Write-Output 'PASS installed Studio onboarding, RTL, approval, simulated scheduler, close, recovery and restart'
Invoke-StudioSetup $remove
# NSIS may relaunch removal from a temp directory.
$deadline = [DateTime]::UtcNow.AddSeconds(60)
while ((Test-Path -LiteralPath $install) -and [DateTime]::UtcNow -lt $deadline) {
    Start-Sleep -Milliseconds 250
}
foreach ($item in $install,$link,$key) {
    if (Test-Path -LiteralPath $item) { throw 'Uninstall left package state behind' }
}
if ((Get-FileHash -LiteralPath $db).Hash -ne $before) { throw 'Uninstall changed the profile' }
& ./target/debug/postral.exe verify
if ($LASTEXITCODE) { throw 'Retained profile failed integrity checks' }
$profileData = & ./target/debug/postral.exe snapshot | ConvertFrom-Json
if ($LASTEXITCODE -or $profileData.posts.Count -ne 1 -or $profileData.posts[0].brand -ne $brand.id -or
    $profileData.posts[0].id -ne $draft.id -or $profileData.posts[0].body -ne $draft.body -or
    $profileData.posts[0].state -ne 'draft') { throw 'Retained draft changed during setup' }
Write-Output 'PASS uninstall, profile retention and native SQLite verification'
