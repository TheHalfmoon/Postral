import unittest
import execution as q


class QueueTest(unittest.TestCase):
    def setUp(self):
        self.a,self.b,self.p = map(q.read,(q.ORIGINAL,q.COMMERCIAL,q.PAIRED))

    def test_dependencies_and_scope(self):
        tasks = q.tasks(self.a,self.b,self.p)
        self.assertEqual(len(tasks),971)
        levels = {t['order']:t['layer'] for t in tasks}
        for t in tasks:
            self.assertTrue(all(levels[p]<t['layer'] for p in t['dependencies']))
            self.assertTrue(t['behavior'] and all(t['tests']))
        video = next(t for t in tasks if t['id']=='PR-FUNC-1619')
        self.assertEqual(video['decision'],'BLOCKED_EXTERNAL')
        self.assertIn(video['id'],self.p['cases'])

    def test_baseline_coverage_after_status_changes(self):
        rows=q.tasks(self.a,self.b,self.p)
        queue,audit=q.triage.review(rows,self.a,self.b,self.p)
        self.assertEqual(audit['checked'],971)
        self.assertEqual(len(queue),803)
        self.assertEqual(len({r['id'] for r in queue}),803)
        self.assertEqual(sum(r['baseline']=='PARTIAL' for r in queue),434)
        before=q.triage.baseline(rows)
        self.assertEqual(set(before)-{x['id'] for x in queue},
                         {k for k,v in before.items() if v in ('VERIFIED','BLOCKED_EXTERNAL')})
        for row in queue:
            self.assertTrue(row['sourceAnchor']['file'] and row['acceptance'])
            self.assertTrue(all(k in before and k!=row['id'] for k in row['related']))
            self.assertNotEqual(row['implementationOwner'],row['verificationOwner'])
            if row['status']=='VERIFIED':
                self.assertIsNone(row['classification'])
                self.assertFalse(row['testsToVerify'])
            else:
                self.assertIn(row['classification'],q.triage.CLASSES)
                self.assertTrue(row['testsToVerify'])
        item=next(r for r in rows if r['id']==queue[0]['id'])
        item.update(decision='VERIFIED',missingFunctionality=None,missingEvidence=None)
        after,_=q.triage.review(rows,self.a,self.b,self.p)
        self.assertEqual(after[0]['status'],'VERIFIED')
        self.assertEqual(before,q.triage.baseline(rows))
        item['id']='unrecognized-id'
        with self.assertRaises(ValueError):
            q.triage.baseline(rows)

    def test_source_inventory_boundaries(self):
        for p in ('../private','/tmp/data','Z:/system','..\\private'):
            with self.assertRaises(ValueError):
                q.triage.inspect(p)
        self.assertEqual(q.triage.inspect('absent/rc4-review.fixture')[0],'absent')
        self.assertEqual(q.triage.inspect('commercial/execution.py')[0],'source')

    def test_no_missing_or_duplicate_ids(self):
        self.b['rows'][0] = self.b['rows'][1]
        with self.assertRaises(ValueError):
            q.tasks(self.a,self.b,self.p)

    def test_unreachable(self):
        for dep in ('A','unknown'):
            with self.assertRaises(ValueError):
                q.layers([dict(order='A',dependencies=[dep])])

    def test_no_promotion_from_differences(self):
        groups = q.classify(self.a,self.p)
        self.assertEqual(groups['counts']['VERIFIED_EQUIVALENT'],len(self.p['cases']))
        hook = next(r for r in self.a['parity'] if r['id']=='PR-FUNC-1627')
        hook['status']='VERIFIED'
        with self.assertRaises(ValueError):
            q.classify(self.a,self.p)


if __name__=='__main__':
    unittest.main()
