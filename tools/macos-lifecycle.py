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
    for name in ['LOCALAPPDATA', 'POSTRAL_DB', 'XDG_DATA_HOME']:
        env.pop(name, None)

    def install():
        run('ditto', '-x', '-k', archive, apps)
        run('codesign', '--verify', '--strict', installed)

    def launch(expected, expected_file=database):
        with tempfile.TemporaryFile(mode='w+', encoding='utf-8', errors='replace') as log:
            try:
                run(installed / 'Contents' / 'MacOS' / executable, '--verify-studio',
                    env=env, cwd=home, stderr=log)
            finally:
                log.seek(0)
                lines = log.read().splitlines()
                for line in lines:
                    if line.startswith(('STUDIO_STAGE ', 'POSTRAL_STUDIO_SNAPSHOT ')):
                        print(line, flush=True)
        if f'POSTRAL_STUDIO_SNAPSHOT {expected}' not in lines:
            raise RuntimeError('Missing webview snapshot')
        if not expected_file.is_file():
            raise RuntimeError('Missing default database')

    def cli(command, payload=None):
        result = run(target / 'debug' / 'postral', command, env=env,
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
    # Check the default paths independently, including a prior CLI workspace.
    legacy_home = work / 'Legacy Home'
    legacy = legacy_home / '.local/share/Postral/postral.db'
    legacy.parent.mkdir(parents=True)
    run(target / 'debug' / 'postral', 'backup', legacy, env=env, cwd=home,
        stdout=subprocess.PIPE)
    env['HOME'] = str(legacy_home)
    launch(1, legacy)
    if (legacy_home / 'Library/Application Support/Postral/postral.db').exists():
        raise RuntimeError('Unexpected empty database beside a legacy workspace')
    env['HOME'] = str(home)
    conflict = subprocess.run([target / 'debug' / 'postral', 'snapshot'],
                              env={**env, 'XDG_DATA_HOME': str(legacy.parent.parent)},
                              cwd=home, capture_output=True, timeout=30)
    if conflict.returncode == 0 or b'Two workspaces found' not in conflict.stderr:
        raise RuntimeError('Conflicting defaults were not rejected')
    shutil.rmtree(installed)
    if installed.exists() or cli('verify')['brands'] != 1 or cli('snapshot')['brands'][0]['id'] != brand['id']:
        raise RuntimeError('Unexpected workspace after removal')
    print('PASS macOS bundle install, webview snapshot, restart, replacement and database retention')


if __name__ == '__main__':
    if sys.platform != 'darwin' or os.environ.get('POSTRAL_RUNNER_TYPE') != 'github-hosted':
        raise SystemExit('Run only on a disposable hosted Mac')
    with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP']) as tmp:
        rehearse(Path(os.environ['CARGO_TARGET_DIR']).resolve(), Path(tmp))
