"""Render an evidence index that GitHub can display without running the local dashboard."""
from collections import Counter
from pathlib import Path
import json
import sys
from urllib.parse import quote

base = Path('docs/master-plan-v1')
def read(name):
    return json.loads((base / (name + '.json')).read_text('utf8'))

def link(name, target):
    assert Path(target).is_file(), target
    return f'[{name}](../{quote(target)})'

def cell(s):
    return str(s).replace('|', r'\|').replace('\n', ' ')

def table(labels, rows):
    def row(values):
        return '| ' + ' | '.join(map(cell, values)) + ' |'
    return [row(labels), row(['---'] * len(labels)), *map(row, rows), '']

r = read('register')
q = read('qualification')
statuses = {k:v for k,v in read('progress').items() if k.startswith('P') and k[1:].isdigit()}
evidence = read('order-evidence')
counts = Counter(t['status'] for t in r['requirements'])
comparison = json.loads(Path('evidence/P05/parity.json').read_bytes())
paired = comparison['summary']
drift = [a['endpoint'] for file in comparison['routes'].values() if file['result'] == 'DIFFERENT'
         for a, b in zip(file['referenceDeclarations'], file['currentDeclarations'], strict=True) if a != b]
assert drift == ['POST /billing/sync'], 'Review changed route declarations before reporting'
unchanged = paired['routes'] - len(drift)
matched, changed = (paired['fixtures'][key] for key in ('MATCH','DIFFERENT'))
assert {o['order'] for o in r['orders']} == set(statuses) == set(evidence)
assert [g['id'] for g in q['gates']] == list('ABCDEFGHIJ')
lines = [
    '# Postral engineering progress',
    '',
    '**Cloud comes first.** [Commercial readiness and release gates](commercial/readiness.md) · [Test record](commercial/verification.md) · [V2 work orders](commercial/Plan.md). The counts below cover the original V1 register.',
    '',
    '**الأولوية للخدمة السحابية.** [الجاهزية التجارية](commercial/readiness.md) · [لوحة المتابعة](commercial/dashboard.html). الأعداد أدناه تخص سجل المتطلبات الأصلي.',
    '',
    'Studio can save, approve and schedule synthetic text. The native queue records simulated outcomes only. No provider has passed live qualification.',
    '',
    '[Plan](master-plan-v1/Plan.md) · [EGM findings](master-plan-v1/goldfish_review_report.md) · [Engineering report](founder-report.md) · [Recovery review](../evidence/P22/review.md) · [Build checks](https://github.com/TheHalfmoon/Postral/actions/workflows/engineering.yml) · [Checkpoint](checkpoint.md)',
    '',
    '## Continuation review',
    '',
    '[EGM continuation](master-plan-v1/implementation_readiness_report.md) · [Acceptance cases](master-plan-v1/continuation.md) · [Independent recheck](../evidence/P22/continuation-recheck.md) · [Test scope review](../evidence/P22/reliability-review.md)',
    '',
    f"All {paired['rows']} [comparisons](parity.md) have records. {paired['rowsWithFixtures']} include executable examples. {matched} examples matched and {changed} differed. Of {paired['routes']} route declarations, {unchanged} matched. `POST /billing/sync` adds an admin permission check. The independent stacks matched {sum(x['status']=='VERIFIED' for x in r['parity'])} registered runtime cases.",
    '',
    '[Draft persistence](pg-roundtrip.md) · [Scheduling](scheduling.md) · [Load and recovery](reliability.md) · [Native media](native-media.md) · [Local SDK](sdk.md) · [Mastodon delivery and metrics](provider-delivery.md)',
    '',
    'The Mastodon adapter requires explicit approval. Only isolated tests have run. The native worker cannot send a social post.',
    '',
    '## Readiness',
    '',
]
lines += table(['Gate', 'Decision', 'Scope'], (
    [g['id']+' · '+g['name'], g['status'], g['reason']] for g in q['gates']))
lines += ['## Requirements', '',
          f"The [register](master-plan-v1/register.json) covers {len(r['requirements'])} requirements and {len(r['parity'])} parity comparisons. Progress on a part of a workflow does not establish parity.", '']
lines += table(['State', 'Requirements'], sorted(counts.items()))
lines += ['## Work orders', '']
lines += table(['Order', 'Goal', 'Status', 'Next verification', 'Record'], (
    [o['order'], o['need'], statuses[o['order']], o['verification'],
     link('Evidence', evidence[o['order']])] for o in r['orders']))
lines += ['## Recorded checks', '',
          'This table keeps earlier failures and later reruns together. The [build history](../evidence/P05/build-notes.md) explains changes between runs.', '']
lines += table(['Check', 'Result', 'Evidence'], (
    [t['name'], t['status'], link(Path(t['evidence']).name, t['evidence'])] for t in q['tests']))
lines += ['## Next engineering work', '', *['- '+s for s in q['next']], '',
          '## حالة المشروع', '',
          'تعمل المسودات والمراجعة والجدولة محليًا ببيانات تجريبية. نتائج النشر محاكاة، ولم يُعتمد النشر الفعلي على أي منصة.', '']
lines += table(['البوابة', 'الحالة', 'نتيجة التحقق'], (
    [g['id'], {'PASS':'اجتاز','PARTIAL':'جزئي','BLOCKED':'متعذّر','FAIL':'أخفق','NOT_APPLICABLE':'لا ينطبق'}[g['status']],g['reasonAr']] for g in q['gates']))
lines += table(['حالة المتطلبات', 'العدد'], sorted(counts.items()))
lines += [f"تشمل المقارنة {paired['rows']} بندًا، منها {paired['rowsWithFixtures']} بندًا بأمثلة منفذة. تطابق {matched} مثالًا واختلف {changed}. تطابق تعريف {unchanged} مسارًا من أصل {paired['routes']}، وأُضيف التحقق من صلاحية المسؤول إلى `POST /billing/sync`. تطابقت {sum(x['status']=='VERIFIED' for x in r['parity'])} حالة تشغيلية مسجلة بين البيئتين.", '',
          'اجتاز موصل ماستودون اختبارات محلية معزولة لإرسال النص وقراءة الإحصاءات. لم يُنشر أي محتوى حقيقي.', '',
          '### العمل التالي', '', *['- '+s for s in q['nextAr']], '',
          '---', 'Regenerate with `python tools/github-report.py`. Check with `python tools/github-report.py --check`.', '']
body = '\n'.join(lines)
out = Path('docs/progress.md')
if '--check' in sys.argv:
    if out.read_text('utf8') != body:
        sys.exit('Regenerate docs/progress.md from the current evidence.')
else:
    out.write_bytes(body.encode('utf8'))
print(len(statuses), 'work orders,', len(q['tests']), 'recorded checks and', len(q['gates']), 'decisions')
