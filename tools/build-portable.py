"""Build and verify a single-host development kit from a clean Postral clone."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile
import zipfile


def run(*cmd, env=None):
    subprocess.run(cmd, check=True, env=env)


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify_cli(executable, work):
    database = work / 'test.db'
    backup = work / 'backup.db'
    recovered = work / 'recovered.db'
    def call(*args, data=None):
        result = subprocess.check_output([executable, *args], cwd=work, timeout=30,
            input=json.dumps(data).encode() if data is not None else None)
        return json.loads(result)
    item = call('--db', database, 'json', data={'op':'brand', 'name':'Example'})
    call('--db', database, 'backup', backup)
    call('restore', backup, recovered)
    check = call('--db', recovered, 'verify')
    snapshot = call('--db', recovered, 'snapshot')
    if check['brands'] != 1 or snapshot['brands'][0]['id'] != item['id']:
        raise RuntimeError('Extracted CLI restore verification failed')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='New ZIP file outside the repository')
    parser.add_argument('--desktop', action='store_true', help='Include the Windows x64 desktop application')
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    output = args.output.resolve()
    if output.is_relative_to(repo) or output.suffix.lower() != '.zip' or output.exists():
        parser.error('Use a new ZIP path outside the checkout')
    os.chdir(repo)
    if git('status', '--porcelain'):
        parser.error('Use a clean checkout so the kit has an exact source revision')
    if args.desktop and (os.name != 'nt' or platform.machine().lower() not in ('amd64','x86_64')):
        parser.error('The portable desktop option targets Windows x64')
    head = git('rev-parse','HEAD')
    output.parent.mkdir(parents=True, exist_ok=True)
    ext = '.exe' if os.name == 'nt' else ''
    with tempfile.TemporaryDirectory(dir=output.parent) as staging:
        stage = Path(staging)
        target = Path(os.environ.get('CARGO_TARGET_DIR', stage / 'target')).resolve()
        env = dict(os.environ, CARGO_TARGET_DIR=str(target))
        native = ['--locked','--manifest-path','native/Cargo.toml']
        run('cargo','test',*native,env=env)
        run('cargo','build',*native,'--bin','postral',env=env)
        run('cargo','build','--locked','--manifest-path','server/Cargo.toml',env=env)
        run('node','--test','server/tests/loopback.cjs',env=env)
        programs = ['postral','postral-personal']
        if args.desktop:
            run('cargo','build',*native,'--features','desktop','--bin','postral-desktop',env=env)
            programs.append('postral-desktop')
        files = {p+ext:target/'debug'/(p+ext) for p in programs}
        for p in ['LICENSE','prototype/NOTICES.txt','prototype/index.html','docs/local-api.md',
                  'docs/personal-server.md','docs/founder-report.md','docs/migration-and-operations.md']:
            files[p] = repo/p
        if args.desktop:
            files['START-HERE.txt'] = repo/'docs/start-here.txt'
            files['docs/desktop.md'] = repo/'docs/desktop.md'
        if git('rev-parse','HEAD') != head or git('status','--porcelain'):
            raise RuntimeError('Source changed during build')
        manifest = {'commit':head, 'source':'https://github.com/TheHalfmoon/Postral/tree/'+head,
                    'host':platform.system(), 'architecture':platform.machine(),
                    'build':'Unsigned local engineering test. Synthetic data only.',
                    'sha256':{k:digest(v.read_bytes()) for k,v in files.items()}}
        candidate = stage / 'candidate.zip'
        with zipfile.ZipFile(candidate, 'x', zipfile.ZIP_DEFLATED) as z:
            for name, src in files.items():
                z.write(src, 'Postral/'+name)
            z.writestr('Postral/manifest.json', json.dumps(manifest,indent=2)+'\n')
        with zipfile.ZipFile(candidate) as z:
            for name, expected in manifest['sha256'].items():
                if digest(z.read('Postral/'+name)) != expected:
                    raise RuntimeError('Archive mismatch in '+name)
            z.extractall(stage)
        cli = stage/'Postral'/('postral'+ext)
        cli.chmod(0o700)
        verify_cli(cli, stage)
        with output.open('xb') as dest, candidate.open('rb') as source:
            shutil.copyfileobj(source, dest)
        print('Verified archive', head, digest(output.read_bytes()))


if __name__ == '__main__':
    main()
