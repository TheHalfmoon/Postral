"""Offline cross-checks, executable directly from the repository root."""
import unittest
import model


class Economics(unittest.TestCase):
    def test_catalog_and_fees(self):
        self.assertEqual(sum(model.mix.values()), 1)
        self.assertEqual(model.arpu, 30)
        self.assertEqual(model.trial_days, 14)
        for plan in model.mix:
            for key in ('aiText', 'aiImages', 'aiVideo'):
                self.assertEqual(model.catalog['plans'][plan]['limits'][key], 0)
        row = model.scenario(100)
        self.assertEqual(row['monthlyExpenses']['payment fees'], 3000*.029 + 3000*.007 + 30)
        self.assertEqual(row['monthlyExpenses']['AI video seconds'], 0)

    def test_costs_and_target(self):
        report = model.build_report()
        self.assertEqual(report['firstPositiveContribution'], 10)
        self.assertLess(model.scenario(9)['grossMarginPct'], 0)
        for rows in (report['base'], report['heavy']):
            self.assertEqual([r['paying'] for r in rows], [10, 100, 1000, 10000, 100000])
            for row in rows:
                n = row['paying']
                self.assertEqual(row['arr'], row['mrr'] * 12)
                self.assertAlmostEqual(sum(row['monthlyExpenses'].values()), row['total'], delta=.1)
                fixed_per_payer = row['total']/n - 30*.036
                self.assertGreaterEqual(row['requiredArpu']*.264 + .005/n, fixed_per_payer)
                self.assertLess((row['requiredArpu']-.01)*.264 - .005/n, fixed_per_payer)

    def test_meters(self):
        base = model.scenario(10)
        self.assertEqual(base['monthlyExpenses']['X URL creates'], 6)
        self.assertAlmostEqual(base['total'], 294.96)
        self.assertEqual(model.scenario(294)['capacityUnits']['workers'], 1)
        self.assertEqual(model.scenario(295)['capacityUnits']['workers'], 2)
        self.assertEqual(model.scenario(10, model.heavy)['monthlyExpenses']['AI video seconds'], 3150)
        self.assertAlmostEqual(model.usage['storage GiB'][1], 1.073741824*.0185)
        self.assertEqual(model.desktop_reference()['tenCopiesStorageUsdBeforeCredits'], .0152)


if __name__ == '__main__':
    unittest.main()
