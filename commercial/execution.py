"""Derive execution records without changing the source registers or awarding credit."""
from pathlib import Path
from collections import Counter
import argparse
import json
from urllib.parse import quote
if __package__:
    from . import triage
else:
    import triage

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'docs/commercial'
REMOTE = 'https://github.com/TheHalfmoon/Postral/'
ORIGINAL = 'docs/master-plan-v1/register.json'
COMMERCIAL = 'docs/commercial/matrix.json'
PAIRED = 'evidence/P05/paired.json'


def read(file):
    return json.loads((ROOT/file).read_bytes())


def layers(orders):
    pending = {}
    for item in orders:
        key = item['order']
        deps = set(item['dependencies'])
        if pending.setdefault(key,deps) != deps:
            raise ValueError('Inconsistent dependencies for '+key)
    levels = {}
    while pending:
        ready = sorted(key for key,deps in pending.items() if deps <= levels.keys())
        if not ready:
            raise ValueError('Missing predecessor or cycle: '+str(sorted(pending)))
        for key in ready:
            deps = pending.pop(key)
            levels[key] = 1 + max((levels[d] for d in deps),default=-1)
    return levels


def link(file):
    return REMOTE + ('tree' if (ROOT/file).is_dir() else 'blob') + '/main/' + quote(file)


def tasks(v1, commercial, paired):
    orders = {item['id']:item for item in v1['orders']}
    levels = layers([*orders.values(),*commercial['rows']])
    work = []
    for group, rows, total in [('original',v1['requirements'],455),('commercial',commercial['rows'],516)]:
        if len(rows)!=total or len({r['id'] for r in rows})!=total:
            raise ValueError(group+' count or ID collision')
        for r in rows:
            key = r['id']
            order = r['order']
            original = group=='original'
            status = r['status'] if original else r['readiness']
            done = status=='VERIFIED'
            name = r['behavior'] if original else r['capability']
            proof = ([r['evidence']] if original else r['evidence']) if status!='NOT_STARTED' else []
            evidence = [path for path in proof if (ROOT/path).exists()]
            candidate = r['implementation']
            if original:
                spec = orders[order]
                if set(spec['dependencies'])!=set(r['dependencies']):
                    raise ValueError(key+' dependencies')
                gap = r.get('scope','No admitted implementation evidence')+' / '+r['verification']
                tests = [r['acceptance'],spec['positive'],spec['negative']]
                if key in paired['cases'] and PAIRED not in evidence:
                    evidence.append(PAIRED)
            else:
                gap = r['gap']
                tests = [r['acceptance']]
            if key=='DOC-dcbd68581f7d':
                tests.append('Register, edit and remove an isolated sink. Trace acknowledged, rejected, redirected and interrupted sends and verify tenant isolation.')
            if done and not evidence:
                raise ValueError('Missing evidence '+key)
            if not done and original and key in paired['cases']:
                gap = 'Check remaining '+name+' behavior beyond '+paired['cases'][key]['contract']
            # A link to a source record is not a passing run. Never invent a remote test.
            reference = ORIGINAL if original else COMMERCIAL
            work.append(dict(registry=group,id=key,order=order,layer=levels[order],
                dependencies=r['dependencies'],decision=status,behavior=r['acceptance'],
                component=r['source'],implementation=candidate,
                evidence=evidence,missingFunctionality=None if done else gap,
                missingEvidence=None if done else r['acceptance'],
                changes=[] if done else [name+' — '+gap],
                tests=tests,verification=link(evidence[0]) if evidence else None,
                record=link(reference),pairedRun=paired['url'] if PAIRED in evidence else None))
    return sorted(work,key=lambda x:(x['layer'],x['order'],x['id']))


def classify(v1, paired):
    decisions = {
        'SRC-89dfffe507':('VERIFIED_INTENTIONAL_IMPROVEMENT','Original timer stayed hourly. Postral changed the interval from 15 to 45 minutes and canceled the prior timer. Both paused and deleted the feed.'),
        'PR-FUNC-1609':('REFERENCE_DEFECT','Public preview failed twice on the original. Require successful RTL rendering in Postral.'),
        'PR-FUNC-1627':('VERIFIED_INTENTIONAL_IMPROVEMENT','Reject non-success and interrupted delivery instead of reporting an acknowledgement.'),
        'PR-FUNC-1632':('VERIFIED_INTENTIONAL_IMPROVEMENT','Permission-free Postral Draft popup replaces the legacy cookie-harvesting background worker and transfers reviewed X and Threads drafts explicitly.'),
        'SRC-467fddd76c':('VERIFIED_INTENTIONAL_IMPROVEMENT','Check persistence, removal and failure acknowledgements with redirect refusal configured. Same underlying fix as PR-FUNC-1627.'),
        'SRC-c888fca02f':('VERIFIED_INTENTIONAL_IMPROVEMENT','Fail-closed 503 BILLING_DISABLED boundary and ADMIN policy guard on /billing/sync prevent unauthorized or unconfigured subscription mutations.'),
        'SRC-b810080db8':('VERIFIED_INTENTIONAL_IMPROVEMENT','Fail-closed 503 BILLING_DISABLED boundary rejects unconfigured /payment/* webhook mutations with zero unintended entitlements.'),
        'SRC-fc9d2dfe16':('VERIFIED_INTENTIONAL_IMPROVEMENT','Fail-closed 503 BILLING_DISABLED boundary rejects duplicate /stripe webhook replays with zero subscription rows created.'),
        'PR-FUNC-1630':('REFERENCE_DEFECT','Reference graph build and service injection failed. Postral command success is unilateral.'),
    }
    paired_delta_keys = {'SRC-89dfffe507', 'PR-FUNC-1609', 'PR-FUNC-1627', 'SRC-467fddd76c'}
    result = []
    for r in v1['parity']:
        key = r['id']
        status = r['status']
        if (key in paired['cases']) != (status=='VERIFIED'):
            raise ValueError('Strict mismatch '+key)
        kind = {'VERIFIED':'VERIFIED_EQUIVALENT','PARTIAL':'PARTIAL_IMPLEMENTATION',
                'BLOCKED_EXTERNAL':'BLOCKED_EXTERNAL'}.get(status,'UNRESOLVED')
        category, reason = decisions.get(key,(kind,r['comparison']['pendingRuntime'] or r['scope']))
        if key in paired_delta_keys:
            delta = paired['differences'][key]
            left,right = delta['reference'],delta['candidate']
            if key=='SRC-89dfffe507':
                common=dict(requestedMinutes=[15,45],paused='TERMINATED',deleted=True)
                assert left==dict(common,timerSeconds=[3600,3600],replaced=0)
                assert right==dict(common,timerSeconds=[900,2700],replaced=1)
            elif key=='PR-FUNC-1609':
                assert left['browser']['statuses']==[500,500] and right['browser']['statuses']==[200]
                assert right['browser']['css']=='rtl'
            else:
                field = 'send' if key.startswith('SRC-') else 'acknowledged'
                assert left[field]==[True]*3 and right[field]==[True,False,False]
                if field=='send':
                    assert right['redirect']=='error'
        evidence_path = (PAIRED if key=='SRC-89dfffe507'
                         else 'docs/commercial/rc5-review.md' if key in ('PR-FUNC-1632','SRC-c888fca02f','SRC-b810080db8','SRC-fc9d2dfe16')
                         else 'docs/commercial/rc3-review.md' if key in decisions
                         else r['evidence'])
        result.append(dict(id=key,strict=status,classification=category,reason=reason,
            evidence=evidence_path,
            run=paired['url'] if key in paired['cases'] or key in decisions else None))
    assert len(result)==len({r['id'] for r in result})==68
    vocabulary = 'VERIFIED_EQUIVALENT VERIFIED_INTENTIONAL_IMPROVEMENT VERIFIED_IDENTITY_DIFFERENCE PARTIAL_IMPLEMENTATION REFERENCE_DEFECT BLOCKED_EXTERNAL UNRESOLVED'.split()
    return dict(counts={k:sum(x['classification']==k for x in result) for k in vocabulary},cases=result)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--id')
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions required')
    inputs = read(ORIGINAL),read(COMMERCIAL),read(PAIRED)
    rows = tasks(*inputs)
    parity = classify(inputs[0],inputs[2])
    queue,audit = triage.review(rows,*inputs)
    rc5_queue = triage.review_rc5(rows,*inputs)
    if args.id:
        selected = [r for r in rows+parity['cases']+rc5_queue+queue if r['id']==args.id]
        if not selected:
            parser.error('Unknown ID')
        print(json.dumps(selected,ensure_ascii=False,indent=2))
        return
    # Preserve docs/commercial/rc4-queue.jsonl unchanged as historical RC4 evidence.
    rc4_path = OUT/'rc4-queue.jsonl'
    if triage.sha256(rc4_path.read_bytes()).hexdigest() != triage.RC4_QUEUE_SHA256:
        raise SystemExit('Historical rc4-queue.jsonl was modified; preserve it unchanged')
    for name,body in [('execution.jsonl',''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rows)),
                      ('rc5-queue.jsonl',''.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n' for r in rc5_queue)),
                      ('classifications.json',json.dumps(parity,ensure_ascii=False,indent=2)+'\n')]:
        path = OUT/name
        if args.check:
            if not path.is_file() or body!=path.read_text('utf8'):
                raise SystemExit('Stale '+name)
        else:
            path.write_text(body,'utf8',newline='\n')
    for group in ('original','commercial'):
        print(group,Counter(r['decision'] for r in rows if r['registry']==group))
    print(parity['counts'])
    print('Source inventory',dict(audit))
    print('RC5 cohort',len(rc5_queue),Counter(r['rc5Classification'] or 'VERIFIED' for r in rc5_queue))


if __name__=='__main__':
    main()
