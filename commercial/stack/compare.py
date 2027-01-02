"""Compare sanitized, independent runner observations. No generated row earns credit automatically."""
import json
from pathlib import Path
import sys

def compare(directory, candidate):
    def read(side, revision):
        result = json.loads((directory / ('paired-'+side) / 'result.json').read_bytes())
        assert result['revision'] == revision
        if 'PR-FUNC-1621' in result['observations']:
            expected=5 if side=='reference' else None
            assert result['diagnostics']['legacyPercentage']==expected
            print('INTENTIONAL',side,'Threads percentage placeholder',expected)
        if 'SRC-e9bca5d376' in result['observations']:
            brand=result['diagnostics']['limitBrand']
            assert brand==('Postiz' if side=='reference' else 'Postral')
            print('INTENTIONAL',side,'connection limit product name',brand)
        if 'PR-FUNC-1609' in result['observations']:
            assert result['diagnostics']['storedDirections']==[side=='candidate']*2
        follow=result['diagnostics']['redirect307']
        assert follow==(['/first','/second'] if side=='reference' else ['/first'])
        print('REDIRECT 307',side,follow)
        assert result['diagnostics']['kickSettings']==dict(valid=side=='candidate',extraDenied=True,
              wrongDiscriminatorDenied=True,overLimitDenied=True)
        print('KICK',side,result['diagnostics']['kickSettings'])
        late=result['diagnostics']['lateStart']
        expected={'state':'ERROR','error':'Already posted','unchanged':False} if side=='reference' else {
            'state':'DRAFT','error':None,'unchanged':True}
        assert late==expected,late
        print('INTENTIONAL',side,'late scheduled worker after draft save',late)
        if 'passwordReset' in result['observations']:
            denied=result['diagnostics']['immediateResetReplayDenied']
            print('RESET',side,'immediate replay denied',denied)
            if side=='candidate':
                assert denied is True
        if side=='candidate':
            assert result['diagnostics']['researchRefused'] is True
            print('INTENTIONAL candidate refuses research without explicit opt-in')
            assert result['diagnostics']['candidateCli']['configurationExit']==0
            print('UNMATCHED PR-FUNC-1630',result['diagnostics']['candidateCli'])
        else:
            assert result['diagnostics']['originalCli']=='TS2339 and missing TemporalService'
            print('UNMATCHED PR-FUNC-1630',result['diagnostics']['originalCli'])
        expected_ai=['timeout','timeout'] if side=='reference' else [503,503]
        assert result['diagnostics']['unconfiguredAI']==expected_ai
        print('UNCONFIGURED AI',side,expected_ai,'credits unchanged')
        billing=result['diagnostics']['billing']
        assert set(billing)=={'SRC-fc9d2dfe16','SRC-b810080db8','SRC-c888fca02f'}
        assert billing['SRC-c888fca02f']['foreignUnchanged']
        assert billing['SRC-fc9d2dfe16']['rows']==0
        if side=='candidate':
            assert billing['SRC-b810080db8']['reads']==[]
        print('BILLING BOUNDARY',side,json.dumps(billing,sort_keys=True))
        return result['observations']
    left = read('reference', 'b951c4a4d88371733c160b680253590bb045d373')
    right = read('candidate', candidate)
    required = {'SRC-f897b1b617','clipRecovery','fixedFeed','SRC-89dfffe507','PR-FUNC-1631','PR-FUNC-1601','PR-FUNC-1603','SRC-0ffb565ae7','SRC-25ac2b8c44',
                'SRC-a72dbe8917','SRC-df133cdb7f','SRC-a2eff5cb74','PR-FUNC-1610','PR-FUNC-1635','SRC-e0b0b4253d','SRC-aabefa2539','PR-FUNC-1628','PR-FUNC-1629','SRC-221b3d514a','SRC-e62f5266cd','configuredCallback',
                'SRC-cca7d48191','SRC-e8b5b4e309','PR-FUNC-1633','SRC-7f8335d868',
                'SRC-5b16120d95','SRC-4632256eae','SRC-dd774eac4b','PR-FUNC-1625','SRC-3f601d3fb9',
                'PR-FUNC-1604','PR-FUNC-1605','PR-FUNC-1606','SRC-01ec385214','SRC-5567af1f12','passwordReset',
                'PR-FUNC-1616','PR-FUNC-1621','SRC-ba5d8905cf',
                'PR-FUNC-1607','PR-FUNC-1618','PR-FUNC-1634','SRC-221421dfb0',
                'PR-FUNC-1626','PR-FUNC-1624','PR-FUNC-1612','PR-FUNC-1611','PR-FUNC-1615','PR-FUNC-1623',
                'SRC-f9c28788bf','SRC-81e1b460de','SRC-f556aad7b9',
                'SRC-8b367d888b','SRC-e9bca5d376',
                'SRC-467fddd76c','PR-FUNC-1627','PR-FUNC-1613','PR-FUNC-1609','controlledConnection','controlledContent','controlledDelivery','PR-FUNC-1620','controlledChannels','PR-FUNC-1614','controlledLimits','PR-FUNC-1622','scopedClips','scopedLibrary','scopedMutations','scopedV1Lifecycle','scopedSettings','pythonReads','scopedReads','multiSchedule','teamRestart','deliveryRestart','SRC-7ba2cfab1a','SRC-e836a030de','controlledMedia','PR-FUNC-1619'}
    for key in sorted(required & left.keys() & right.keys()):
        if key=='scopedSettings':
            # Kick requires the discriminator fixed by the candidate's DTO.
            # Record the mismatch separately and compare every other field directly.
            before=left[key]['schemas'].pop('kick')
            after=right[key]['schemas'].pop('kick')
            common=dict(maxLength=500,rules=False,tools=[])
            assert before==dict(common,fields=[],required=[])
            assert after==dict(common,fields=['__type'],required=['__type'])
            print('INTENTIONAL','kickDiscovery',json.dumps(dict(reference=before,candidate=after),sort_keys=True))
            assert len(left[key]['schemas'])==34
        if key=='SRC-89dfffe507':
            common=dict(requestedMinutes=[15,45],paused='TERMINATED',deleted=True)
            assert left[key]==dict(common,timerSeconds=[3600,3600],replaced=0)
            assert right[key]==dict(common,timerSeconds=[900,2700],replaced=1)
            print('INTENTIONAL',key,json.dumps(dict(reference=left[key],candidate=right[key]),sort_keys=True))
            continue
        if key=='PR-FUNC-1609':
            before,after=left[key].copy(),right[key].copy()
            assert before.pop('reply')=='<p>تحديث جديد</p>'
            assert after.pop('reply')=='<p dir="rtl">تحديث جديد</p>'
            assert before.pop('browser')=={'statuses':[500,500]}
            assert after.pop('browser')=={'statuses':[200],'direction':'rtl','css':'rtl',
                                          'en':'Updated thread Read story','ar':'تحديث جديد',
                                          'link':'https://example.invalid/story','image':[1,1]}
            assert before==after,key
            print('INTENTIONAL',key,json.dumps({'reference':left[key],'candidate':right[key]},ensure_ascii=False,sort_keys=True))
            continue
        if key in ('PR-FUNC-1627','SRC-467fddd76c'):
            before,after=left[key].copy(),right[key].copy()
            field='acknowledged' if key=='PR-FUNC-1627' else 'send'
            assert before.pop(field)==[True,True,True] and after.pop(field)==[True,False,False]
            if key=='SRC-467fddd76c':
                assert before.pop('redirect')=='default' and after.pop('redirect')=='error'
            assert before==after,key
            print('INTENTIONAL',key,json.dumps({'reference':left[key],'candidate':right[key]},sort_keys=True))
            continue
        assert left[key] == right[key], key
        print('MATCH',key,json.dumps(left[key],ensure_ascii=False,sort_keys=True))

    assert left.keys() == right.keys() == required, sorted(required - (left.keys() & right.keys()))

if __name__ == '__main__':
    compare(Path(sys.argv[1]), sys.argv[2])
