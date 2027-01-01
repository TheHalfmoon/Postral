"""Check committed observations against GitHub while logs are retained. Never assign credit."""
import json
from pathlib import Path
import re
import subprocess

REPO = 'TheHalfmoon/Postral'
ROOT = Path(__file__).resolve().parents[2]


def gh(*args):
    return subprocess.check_output(['gh', 'run', 'view', *args, '--repo', REPO]).decode('utf8')


def verify():
    if not __debug__:
        raise RuntimeError('Assertions required')
    evidence = json.loads((ROOT / 'evidence/P05/paired.json').read_bytes())
    assert evidence['reference'] == 'b951c4a4d88371733c160b680253590bb045d373'
    run = evidence['url'].split('/')[-1]
    assert run.isdecimal()
    result = json.loads(gh(run, '--json', 'headSha,jobs,conclusion,url,workflowName'))
    assert result['url'] == evidence['url'] and result['headSha'] == evidence['candidate']
    assert result['workflowName'] == 'Postral paired runtime' and result['conclusion'] == 'success'
    jobs = {job['name']: job for job in result['jobs']}
    assert len(result['jobs']) == 3 and set(jobs) == {'runtime (reference)', 'runtime (candidate)', 'compare'}
    assert all(job['conclusion'] == 'success' for job in jobs.values())
    assert {name: job['url'] for name, job in jobs.items()} == evidence['jobs']
    log = gh(run, '--job', str(jobs['compare']['databaseId']), '--log')
    matched, differences = {}, {}
    for line in log.splitlines():
        item = re.search(r'Z (MATCH|INTENTIONAL) (\S+) (\{.+\})$', line)
        if not item:
            continue
        verdict, key, payload = item.groups()
        assert key not in matched and key not in differences, key
        (matched if verdict == 'MATCH' else differences)[key] = json.loads(payload)
    for key, record in evidence['cases'].items():
        assert matched.pop(key) == record['observations'], key
    assert matched == evidence['supporting']
    assert differences == evidence.get('differences', {})
    print('GitHub observations verified', run, len(evidence['cases']), 'registered,',
          len(matched), 'supporting,', len(differences), 'differing')


if __name__ == '__main__':
    verify()
