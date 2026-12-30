"""Print source locale counts from the acquired revision, without using the working tree."""
import json
import subprocess
from pathlib import Path

BASE = 'fac8de3eda2c79babfba1e962f0e4730479120e7'
ROOT = Path(__file__).resolve().parents[2]
PREFIX = 'libraries/react-shared-libraries/src/translation/locales'


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT).decode('utf-8')


files = git('ls-tree', '-r', '--name-only', BASE, '--', PREFIX).splitlines()
langs = [f.split('/')[-2] for f in files if f.endswith('/translation.json')]
ar, en = (json.loads(git('show', f'{BASE}:{PREFIX}/{lang}/translation.json')) for lang in ('ar', 'en'))
print(json.dumps(dict(revision=BASE, directories=langs, en=len(en), ar=len(ar),
                      missing_ar=sorted(en.keys()-ar.keys()), extra_ar=sorted(ar.keys()-en.keys()),
                      equal_values=sorted(k for k in ar.keys() & en.keys() if ar[k]==en[k]),
                      legacy_ar_values=sum('postiz' in str(v).lower() for v in ar.values())),
                 ensure_ascii=False, indent=2))
