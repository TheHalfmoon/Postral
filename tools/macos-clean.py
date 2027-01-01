"""Validate the packaged Mac application from a successful engineering run."""
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import subprocess
import tarfile
import tempfile
import time
import zipfile


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def unpack(kit, home, revision):
    documents = {'LICENSE', 'prototype/NOTICES.txt', 'docs/local-api.md', 'docs/personal-server.md',
                 'docs/desktop.md', 'docs/linux.md', 'docs/founder-report.md'}
    expected = documents | {'postral', 'postral-personal', 'postral-desktop', 'Postral.app.zip'}
    with tarfile.open(kit, 'r:gz') as archive:
        names = archive.getnames()
        require(len(names) == len(expected) + 1 and
                set(names) == {'Postral/' + s for s in expected | {'manifest.json'}} and
                all(member.isfile() and member.size < 512 * 1024**2 for member in archive),
                'Unexpected kit inventory')
        manifest = json.load(archive.extractfile('Postral/manifest.json'))
        require(manifest['os'] == 'Darwin' and manifest['revision'] == revision and
                manifest['source'] == 'https://github.com/TheHalfmoon/Postral/tree/' + revision and
                manifest['architecture'] == platform.machine() and set(manifest['sha256']) == expected,
                'Wrong platform, revision or manifest')
        for name in expected:
            data = archive.extractfile('Postral/' + name).read()
            require(hashlib.sha256(data).hexdigest() == manifest['sha256'][name], 'Hash mismatch')
            if name in {'Postral.app.zip', 'postral'}:
                (home / name).write_bytes(data)
    print('PASS kit inventory, revision and hashes', revision, platform.machine())
    bundle = home / 'Postral.app.zip'
    cli = home / 'postral'
    cli.chmod(0o700)
    with zipfile.ZipFile(bundle) as z:
        for member in z.infolist():
            path = Path(member.filename)
            require(not path.is_absolute() and '..' not in path.parts and
                    path.parts[0] in {'Postral.app', '__MACOSX'} and
                    (member.external_attr >> 16) & 0o170000 in {0, 0o040000, 0o100000},
                    'Invalid zip member')
    return bundle, cli


def check(kit, home, revision):
    current = unpack(kit, home, revision)
    prior = os.environ.get('PRIOR_REVISION')
    first = current
    if prior:
        require(re.fullmatch('[0-9a-f]{40}', prior) and prior != revision,
                'Expected a distinct prior revision')
        previous = home / 'previous'
        previous.mkdir()
        first = unpack(kit.parent.parent / 'prior-kit/kit.tar.gz', previous, prior)
    apps = home / 'Applications'
    installed = apps / 'Postral.app'
    apps.mkdir()
    env = {'HOME': str(home), 'PATH': '/usr/bin:/bin', 'TMPDIR': str(home), 'LANG': 'en_US.UTF-8'}

    def run(*args, text=''):
        return subprocess.run(args, check=True, text=True, capture_output=True, cwd=home,
                              timeout=60, env=env, input=text)

    def install(bundle):
        run('ditto', '-x', '-k', bundle, apps)
        run('codesign', '--verify', '--strict', installed)
        contents = installed / 'Contents'
        info = plistlib.loads((contents / 'Info.plist').read_bytes())
        require(info['CFBundleIdentifier'] == 'app.postral.studio' and
                info['CFBundleExecutable'] == 'postral-desktop', 'Unexpected application identity')
        binary = contents / 'MacOS/postral-desktop'
        run('lipo', binary, '-verify_arch', platform.machine())
        version = info['CFBundleShortVersionString']
        require(re.fullmatch(r'[0-9]+[.][0-9]+[.][0-9]+', version), 'Unexpected version')
        return binary, tuple(map(int, version.split('.')))

    binary, first_version = install(first[0])
    cli = first[1]
    database = home / 'Library/Application Support/Postral/postral.db'
    require(not database.exists(), 'Expected an empty profile')

    def launch(count):
        result = run(binary, '--verify-studio')
        require(f'POSTRAL_STUDIO_SNAPSHOT {count}' in result.stderr.splitlines()
                and database.is_file(), 'Missing native workspace snapshot')

    def invoke(**request):
        return json.loads(run(cli, 'json', text=json.dumps(request)).stdout)

    launch(0)
    name = 'اختبار Postral'
    item = invoke(op='brand', name=name)
    target = dict(brand=item['id'], id='mac-recovery')
    body = 'مرحباً Postral'
    draft = invoke(op='draft', account='x', body=body, **target)
    snapshot = invoke(op='snapshot')
    require(snapshot['brands'] == [dict(id=item['id'], name=name)] and
            snapshot['posts'][0]['body'] == body and draft['state'] == 'draft', 'Unexpected workspace')
    launch(1)
    backup = home / 'before-setup.db'
    restored = home / 'restored.db'
    run(cli, '--db', database, 'backup', backup)
    import runpy
    helpers = runpy.run_path(str(Path(__file__).with_name("interruption.py")))
    def validate(archive, folder):
        folder.mkdir()
        return unpack(archive, folder, revision)
    helpers["reject_corrupt"](kit, "Postral.app.zip", validate, binary, database)
    installed.rename(home / 'Prior.app')
    binary, version = install(current[0])
    if prior:
        require(first_version < version, 'Upgrade requires an older package version')
    cli = current[1]
    helpers["check_kit"](cli, home)
    launch(1)
    require(invoke(op='snapshot') == snapshot, 'Replacement lost workspace data')
    run(cli, 'restore', backup, restored)
    run(cli, '--db', restored, 'verify')
    require(json.loads(run(cli, '--db', restored, 'snapshot').stdout) == snapshot,
            'Restored workspace differs from the pre-install draft')
    print('PASS CLI backup, restore, integrity and exact draft snapshot')
    old = '.'.join(map(str, first_version))
    new = '.'.join(map(str, version))
    print(f'PASS upgrade {old} to {new}' if prior else 'PASS same-kit reinstall', platform.machine())

    approved = invoke(op='approve', rev=draft['rev'], **target)
    job = invoke(op='schedule', rev=approved['rev'], at=int(time.time()) + 5, **target)
    require(job['state'] == 'scheduled', 'Schedule admission failed')
    with subprocess.Popen([binary, '--background'], cwd=home, env=env) as app:
        try:
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                require(app.poll() is None, 'Premature desktop exit')
                snapshot = invoke(op='snapshot')
                if snapshot['posts'][0]['state'] == 'simulated':
                    break
                time.sleep(.5)
            else:
                raise RuntimeError('Installed background scheduler missed the job')
            require(snapshot['posts'][0]['body'] == body, 'Lost bilingual text')
            app.kill()
            require(app.wait(timeout=30) == -9, 'Expected a forced stop')
        finally:
            if app.poll() is None:
                app.kill()
    launch(1)
    require(invoke(op='snapshot') == snapshot, 'Recovery changed the workspace')
    print('PASS native webview restart, draft retention, background simulation and forced-stop recovery')
    shutil.rmtree(installed)
    require(not installed.exists() and database.is_file() and
            json.loads(run(cli, 'verify').stdout)['brands'] == 1 and
            json.loads(run(cli, 'snapshot').stdout) == snapshot, 'Profile changed after removal')
    print('PASS removal, exact bilingual snapshot retention and SQLite verification')


if __name__ == '__main__':
    require(platform.system() == 'Darwin' and os.environ.get('POSTRAL_RUNNER_TYPE') == 'github-hosted',
            'Requires a clean hosted Mac')
    root = Path(os.environ['RUNNER_TEMP'])
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        check(root / 'mac-kit/kit.tar.gz', Path(tmp), os.environ['SOURCE_REVISION'])
