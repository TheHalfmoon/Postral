"""Package and rehearse a local macOS app in a disposable home on a hosted runner."""
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile


def run(*args, **kwargs):
    return subprocess.run(args, check=True, timeout=60, **kwargs)


def assemble(target, bundle):
    config = json.loads(Path('native/tauri.conf.json').read_text(encoding='utf-8'))
    executable = config['mainBinaryName']
    contents = bundle / 'Contents'
    binary = contents / 'MacOS' / executable
    resources = contents / 'Resources'
    binary.parent.mkdir(parents=True)
    resources.mkdir()
    shutil.copy2(target / 'debug' / executable, binary)
    for source in ['LICENSE', 'prototype/NOTICES.txt']:
        shutil.copyfile(source, resources / Path(source).name)
    info = dict(CFBundleIdentifier=config['identifier'], CFBundleName=config['productName'],
                CFBundleExecutable=executable, CFBundlePackageType='APPL',
                CFBundleShortVersionString=config['version'], CFBundleVersion=config['version'],
                CFBundleInfoDictionaryVersion='6.0', NSHighResolutionCapable=True)
    (contents / 'Info.plist').write_bytes(plistlib.dumps(info))
    run('plutil', '-lint', contents / 'Info.plist')
    # Local ad hoc signature only. No certificate, keychain identity or Apple service.
    run('codesign', '--force', '--sign', '-', '--timestamp=none', bundle)
    run('codesign', '--verify', '--strict', bundle)
    archive = target / 'Postral.app.zip'
    if archive.exists():
        raise RuntimeError('Expected a fresh build directory')
    run('ditto', '-c', '-k', '--keepParent', bundle, archive)
    return archive, executable


def rehearse(target, work):
    archive, executable = assemble(target, work / 'Postral.app')
    home = work / 'Test Home'
    apps = home / 'Applications'
    apps.mkdir(parents=True)
    installed = apps / 'Postral.app'
    database = home / 'Library' / 'Application Support' / 'Postral' / 'postral.db'
    env = {**os.environ, 'HOME': str(home)}
    for name in ['LOCALAPPDATA', 'POSTRAL_DB']:
        env.pop(name, None)

    def install():
        run('ditto', '-x', '-k', archive, apps)
        run('codesign', '--verify', '--strict', installed)

    def launch(expected):
        process = run(installed / 'Contents' / 'MacOS' / executable, '--verify-studio',
                      env=env, cwd=home, stderr=subprocess.PIPE, text=True)
        if f'POSTRAL_STUDIO_SNAPSHOT {expected}' not in process.stderr.splitlines():
            raise RuntimeError('Missing webview snapshot')
        if not database.is_file():
            raise RuntimeError('Missing default database')

    def cli(command, payload=None):
        result = run(target / 'debug' / 'postral', '--db', database, command,
                     input=json.dumps(payload), stdout=subprocess.PIPE, text=True, cwd=home)
        return json.loads(result.stdout)

    install()
    launch(0)
    brand = cli('json', {'op': 'brand', 'name': 'Example'})
    launch(1)
    # Reinstall the same revision, without assuming any migration from a release.
    installed.rename(work / 'Prior.app')
    install()
    launch(1)
    shutil.rmtree(installed)
    if installed.exists() or cli('verify')['brands'] != 1 or cli('snapshot')['brands'][0]['id'] != brand['id']:
        raise RuntimeError('Unexpected workspace after removal')
    print('PASS macOS bundle install, webview snapshot, restart, replacement and database retention')


if __name__ == '__main__':
    if sys.platform != 'darwin' or os.environ.get('POSTRAL_RUNNER_TYPE') != 'github-hosted':
        raise SystemExit('Run only on a disposable hosted Mac')
    with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP']) as tmp:
        rehearse(Path(os.environ['CARGO_TARGET_DIR']).resolve(), Path(tmp))
