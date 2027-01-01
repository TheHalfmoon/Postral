"""Validate the packaged Mac application from a successful engineering run."""
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import shutil
import subprocess
import tarfile
import tempfile
import zipfile


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def check(kit, home, revision):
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
    apps = home / 'Applications'
    installed = apps / 'Postral.app'
    with zipfile.ZipFile(bundle) as z:
        for member in z.infolist():
            path = Path(member.filename)
            require(not path.is_absolute() and '..' not in path.parts and
                    path.parts[0] in {'Postral.app', '__MACOSX'} and
                    (member.external_attr >> 16) & 0o170000 in {0, 0o040000, 0o100000},
                    'Invalid zip member')
    apps.mkdir()
    env = {'HOME': str(home), 'PATH': '/usr/bin:/bin', 'TMPDIR': str(home), 'LANG': 'en_US.UTF-8'}

    def run(*args, text=''):
        return subprocess.run(args, check=True, text=True, capture_output=True, cwd=home,
                              timeout=60, env=env, input=text)

    run('ditto', '-x', '-k', bundle, apps)
    run('codesign', '--verify', '--strict', installed)
    contents = installed / 'Contents'
    info = plistlib.loads((contents / 'Info.plist').read_bytes())
    require(info['CFBundleIdentifier'] == 'app.postral.studio' and
            info['CFBundleExecutable'] == 'postral-desktop', 'Unexpected application identity')
    binary = contents / 'MacOS/postral-desktop'
    run('lipo', binary, '-verify_arch', platform.machine())
    database = home / 'Library/Application Support/Postral/postral.db'
    require(not database.exists(), 'Expected an empty profile')

    def launch(count):
        result = run(binary, '--verify-studio')
        require(f'POSTRAL_STUDIO_SNAPSHOT {count}' in result.stderr.splitlines()
                and database.is_file(), 'Missing native workspace snapshot')

    launch(0)
    payload = {'op': 'brand', 'name': 'اختبار Postral'}
    item = json.loads(run(cli, 'json', text=json.dumps(payload)).stdout)
    snapshot = json.loads(run(cli, 'snapshot').stdout)
    require(snapshot['brands'][0]['id'] == item['id'] and
            snapshot['brands'][0]['name'] == payload['name'], 'Unexpected workspace')
    launch(1)
    print('PASS installed native webview read an empty workspace and restarted with one brand')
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
