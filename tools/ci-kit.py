"""Check and package an allowlist of engineering outputs on a temporary runner."""
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import runpy
import subprocess
import tarfile
import tempfile


def package():
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    if os.environ.get('GITHUB_SHA', head) != head:
        raise RuntimeError('Checkout and workflow revisions differ')
    target = Path(os.environ['CARGO_TARGET_DIR']).resolve()
    dest = Path(os.environ['RUNNER_TEMP']).resolve() / 'postral-ci'
    dest.mkdir(exist_ok=False)
    windows = platform.system() == 'Windows'
    suffix = '.exe' if windows else ''
    programs = ['postral', 'postral-personal']
    if platform.system() in ('Windows', 'Darwin'):
        programs.append('postral-desktop')
    files = {name+suffix:target/'debug'/(name+suffix) for name in programs}
    if windows:
        version = json.loads(Path('native/tauri.conf.json').read_text('utf8'))['version']
        installer = f'Postral-{version}-x64-setup.exe'
        files[installer] = Path(os.environ['POSTRAL_PACKAGE_DIR']) / installer
    elif platform.system() == 'Darwin':
        files['Postral.app.zip'] = target/'Postral.app.zip'
    elif platform.system() == 'Linux':
        files['Postral-Draft.zip'] = root/'Postral-Draft.zip'
    for name in ['LICENSE','prototype/NOTICES.txt','docs/local-api.md','docs/personal-server.md',
                 'docs/desktop.md','docs/linux.md','docs/founder-report.md']:
        files[name] = root/name
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        verify = runpy.run_path(str(root/'tools/build-portable.py'))['verify_cli']
        verify(files['postral'+suffix], Path(tmp))
    record = dict(revision=head, os=platform.system(), architecture=platform.machine(),
                  source='https://github.com/TheHalfmoon/Postral/tree/'+head,
                  purpose='Unsigned engineering rehearsal. Synthetic data only.', sha256={})
    out = dest/'kit.tar.gz'
    with tarfile.open(out,'x:gz') as archive:
        for name, path in files.items():
            if path.is_symlink() or not path.is_file() or not path.stat().st_size:
                raise RuntimeError('Missing or unsafe package member '+name)
            data = path.read_bytes()
            record['sha256'][name] = hashlib.sha256(data).hexdigest()
            info = tarfile.TarInfo('Postral/'+name)
            info.size = len(data)
            info.mode = 0o755 if name in programs or name.endswith('.exe') else 0o644
            archive.addfile(info, io.BytesIO(data))
        raw = (json.dumps(record, indent=2)+'\n').encode()
        info = tarfile.TarInfo('Postral/manifest.json')
        info.size = len(raw)
        archive.addfile(info, io.BytesIO(raw))
    with tarfile.open(out,'r:gz') as archive:
        if set(archive.getnames()) != {'Postral/'+n for n in [*files,'manifest.json']}:
            raise RuntimeError('Unexpected archive member')
        for n, sha in record['sha256'].items():
            if hashlib.sha256(archive.extractfile('Postral/'+n).read()).hexdigest()!=sha:
                raise RuntimeError('Archive mismatch '+n)
    print(json.dumps(record, indent=2))


if __name__ == '__main__':
    package()
