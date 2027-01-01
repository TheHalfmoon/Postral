"""Fresh-host qualification of an unsigned Windows kit. Never run on a user PC."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import time
import uuid


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unpack(archive, dest, revision):
    # Reject extra, duplicate, aliased and non-regular entries before writing
    # anything. The manifest never gets to choose paths on the target host.
    with tarfile.open(archive, "r:gz") as bundle:
        members = bundle.getmembers()
        installers = [m.name for m in members if re.fullmatch(
            r"Postral/Postral-(\d+\.\d+\.\d+)-x64-setup\.exe", m.name)]
        require(len(installers) == 1, "Expected one Windows installer")
        setup = installers[0].split("/")[1]
        files = {setup, "postral.exe", "postral-desktop.exe", "postral-personal.exe",
                 "LICENSE", "prototype/NOTICES.txt", "docs/local-api.md", "docs/personal-server.md",
                 "docs/desktop.md", "docs/linux.md", "docs/founder-report.md"}
        allowed = {"Postral/" + name for name in files | {"manifest.json"}}
        require(len(members) == len(allowed) and {m.name for m in members} == allowed
                and all(m.isfile() and 0 < m.size <= 256 * 1024**2 for m in members),
                "Invalid or incomplete Windows kit")
        manifest = json.load(bundle.extractfile("Postral/manifest.json"))
        require(manifest["revision"] == revision and manifest["os"] == "Windows"
                and manifest["architecture"].lower() in ("amd64", "x86_64")
                and manifest["source"] == "https://github.com/TheHalfmoon/Postral/tree/" + revision
                and set(manifest["sha256"]) == files, "Wrong revision, platform or manifest")
        dest.mkdir()
        for name in sorted(files):
            data = bundle.extractfile("Postral/" + name).read()
            require(digest(data) == manifest["sha256"][name], "Digest mismatch for " + name)
            output = dest / name
            output.parent.mkdir(exist_ok=True)
            with output.open("xb") as stream:
                stream.write(data)
    print("PASS pinned revision, exact kit inventory and all member hashes", revision,
          "installer SHA256", manifest["sha256"][setup], flush=True)
    return dest / setup, setup.split("-")[1]


def wait_for(test, description, seconds=45):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if test():
            return
        time.sleep(.3)
    raise RuntimeError("Timed out waiting for " + description)


def close_studio(child):
    import ctypes as c
    from ctypes import wintypes as w
    user = c.windll.user32
    sent = []

    @c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def visit(hwnd, _):
        pid, title = w.DWORD(), c.create_unicode_buffer(256)
        user.GetWindowThreadProcessId(w.HWND(hwnd), c.byref(pid))
        if pid.value == child.pid:
            user.GetWindowTextW(w.HWND(hwnd), title, len(title))
            if title.value.startswith("Postral") and not user.IsWindowVisible(w.HWND(hwnd)):
                sent.append(user.PostMessageW(w.HWND(hwnd), 0x10, 0, 0))
        return True

    user.EnumWindows(visit, 0)
    require(any(sent), "No hidden Studio window belonging to the test process")


def main():
    env = os.environ
    require(sys.platform == "win32" and env.get("GITHUB_ACTIONS") == "true"
            and env.get("POSTRAL_RUNNER_TYPE") == "github-hosted"
            and env.get("GITHUB_REPOSITORY") == "TheHalfmoon/Postral"
            and env.get("GITHUB_REF") == "refs/heads/main"
            and not Path("target").exists()
            and set(Path("native").rglob("*")) == {
                Path("native/migrations"), Path("native/migrations/001.sql")}
            and Path("native/migrations/001.sql").is_file(),
            "Requires a fresh official hosted runner without a build tree")
    import winreg
    root = Path(env["RUNNER_TEMP"]) / "clean-kit"
    kit = root / "checked"
    setup, version = unpack(root / "kit.tar.gz", kit, env["GITHUB_SHA"])
    local = Path(env["LOCALAPPDATA"])
    profile = local / "Postral"
    db = profile / "postral.db"
    install = local / "Programs" / "Postral Studio"
    desktop = install / "postral-desktop.exe"
    uninstall = install / "Uninstall.exe"
    shortcut = Path(env["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs/Postral Studio.lnk"
    key = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\PostralStudio"

    def registration():
        try:
            handle = winreg.OpenKey(winreg.HKEY_CURRENT_USER, key, 0,
                                    winreg.KEY_READ | winreg.KEY_WOW64_64KEY)
        except FileNotFoundError:
            return None
        with handle:
            return tuple(winreg.QueryValueEx(handle, field)[0]
                         for field in ("DisplayVersion", "UninstallString"))

    require(not any(p.exists() for p in (profile, install, shortcut))
            and registration() is None, "Prior installation or user profile")
    # Keep development tools and CI credentials out of all child environments.
    system = Path(env["SystemRoot"]) / "System32"
    child_env = {k: env[k] for k in (
        "SystemRoot", "WINDIR", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP",
        "ProgramFiles", "ProgramFiles(x86)", "ProgramData", "COMSPEC", "USERNAME",
        "COMPUTERNAME", "SystemDrive", "CommonProgramFiles", "PUBLIC") if k in env}
    # The hosted image bundles Docker under System32. All test programs
    # are addressed by absolute path. Give the product an empty search path.
    work = root / "empty"
    work.mkdir()
    child_env.update(PATH=str(work),
                     DOCKER_HOST="npipe:////./pipe/postral-disconnected-" + uuid.uuid4().hex)
    for command in ("node.exe", "npm.cmd", "docker.exe", "cargo.exe"):
        require(not shutil.which(command, path=child_env["PATH"]), "Unexpected runtime " + command)
    options = dict(env=child_env, cwd=work, creationflags=subprocess.CREATE_NO_WINDOW)

    def run(exe, *args, data=None):
        return subprocess.run([str(exe), *args], input=data, capture_output=True,
                              check=True, timeout=90, **options).stdout

    def invoke(**request):
        return json.loads(run(active_kit / "postral.exe", "json",
                              data=json.dumps(request).encode()))

    def install_package(kit, setup, version):
        run(setup, "/S")
        require(registration() == (version, f'"{uninstall}"') and uninstall.is_file()
                and shortcut.is_file(), "Missing per-user setup metadata")
        for target, source in ((desktop, "postral-desktop.exe"), (install / "LICENSE.txt", "LICENSE"),
                               (install / "Studio-NOTICES.txt", "prototype/NOTICES.txt")):
            require(digest(target.read_bytes()) == digest((kit / source).read_bytes()),
                    "Changed installed file " + source)

    first_kit, first_setup, first_version = kit, setup, version
    prior = env.get("PRIOR_REVISION")
    if prior:
        require(re.fullmatch("[0-9a-f]{40}", prior) and prior != env["GITHUB_SHA"],
                "Expected a distinct prior revision")
        first_kit = root / "previous"
        first_setup, first_version = unpack(root.parent / "prior-kit/kit.tar.gz", first_kit, prior)
        require(tuple(map(int, first_version.split("."))) < tuple(map(int, version.split("."))),
                "Upgrade requires an older package version")
    install_package(first_kit, first_setup, first_version)
    print("PASS fresh per-user installation, registration and installed hashes", flush=True)
    powershell = system / "WindowsPowerShell/v1.0/powershell.exe"

    def webviews(parent=None):
        query = "Name='msedgewebview2.exe'"
        if parent:
            query += f" AND ParentProcessId={parent}"
        script = (f'Get-CimInstance Win32_Process -ErrorAction Stop -Filter "{query}" | '
                  "Where-Object { $_.CommandLine -and $_.CommandLine.Contains("
                  "(Join-Path $env:LOCALAPPDATA 'Postral\\WebView2')) } | "
                  "ForEach-Object { 'ready' }")
        return run(powershell, "-NoProfile", "-NonInteractive", "-Command", script).strip()

    backup = root / "before-setup.db"
    restored = root / "restored.db"
    # The first launch must create the default SQLite profile on its own.
    for attempt in range(3):
        active_kit = first_kit if attempt == 0 else kit
        if attempt == 1:
            run(first_kit / "postral.exe", "--db", db, "backup", backup)
            import runpy
            helpers = runpy.run_path(str(Path(__file__).with_name("interruption.py")))
            helpers["reject_corrupt"](root / "kit.tar.gz", setup.name,
                lambda archive, folder: unpack(archive, folder, env["GITHUB_SHA"]), desktop, db)
            before = digest(db.read_bytes())
            install_package(kit, setup, version)
            require(digest(db.read_bytes()) == before, "Setup changed the closed profile")
            cli = kit / "postral.exe"
            helpers["check_kit"](cli, root)
            run(cli, "restore", backup, restored)
            run(cli, "--db", restored, "verify")
            require(json.loads(run(cli, "--db", restored, "snapshot")) == saved,
                    "Restored workspace differs from the pre-install draft")
            print("PASS CLI backup, restore, integrity and exact draft snapshot", flush=True)
        args = [str(desktop), "--background"]
        if attempt != 1:
            args.append("--exit-on-close")
        with subprocess.Popen(args, **options) as app:
            try:
                def ready():
                    require(app.poll() is None, "Premature exit")
                    return db.is_file() and webviews(app.pid) == b"ready"

                wait_for(ready, "installed WebView2 child and default database", 60)
                if attempt == 0:
                    brand = invoke(op="brand", name="اختبار")["id"]
                    target = dict(brand=brand, id="clean-host")
                    draft = invoke(op="draft", account="x", body="مرحباً Postral", **target)
                    saved = invoke(op="snapshot")
                    require(saved["posts"][0]["state"] == "draft"
                            and saved["posts"][0]["body"] == draft["body"], "Lost draft")
                else:
                    require(invoke(op="snapshot") == saved, "Restart changed the workspace")
                if attempt == 1:
                    print(f"PASS upgrade {first_version} to {version}" if prior
                          else "PASS same-kit reinstall", flush=True)
                close_studio(app)
                if attempt == 1:
                    approved = invoke(op="approve", rev=draft["rev"], **target)
                    job = invoke(op="schedule", rev=approved["rev"], at=int(time.time())+5, **target)
                    require(job["state"] == "scheduled", "Schedule admission failed")
                    wait_for(lambda: invoke(op="snapshot")["posts"][0]["state"] == "simulated",
                             "installed native scheduler")
                    saved = invoke(op="snapshot")
                    require(saved["posts"][0]["body"] == "مرحباً Postral", "Lost text")
                    require(app.poll() is None, "Background host exited after window close")
                    app.kill()
                    require(app.wait(timeout=30) != 0, "Expected a forced stop")
                else:
                    require(app.wait(timeout=30) == 0, "Unclean desktop exit")
            finally:
                if app.poll() is None:
                    app.kill()
        wait_for(lambda: not webviews(), "WebView2 shutdown", 90)
    print("PASS preserved draft, close-to-tray simulation, forced stop, restart and two clean exits "
          "with empty search path and disconnected Docker endpoint", flush=True)
    before = digest(db.read_bytes())
    run(uninstall, "/S")
    wait_for(lambda: not install.exists() and not shortcut.exists() and registration() is None,
             "removal of executable, shortcut and registration")
    require(digest(db.read_bytes()) == before, "Uninstall modified the database")
    run(kit / "postral.exe", "verify")
    require(invoke(op="snapshot") == saved, "Uninstall lost user data")
    print("PASS clean uninstall with intact database and exact retained snapshot")


if __name__ == "__main__":
    main()
