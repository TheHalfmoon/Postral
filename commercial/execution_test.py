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
