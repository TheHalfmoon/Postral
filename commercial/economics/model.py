"""Offline USD monthly contribution model. See README.md for source terms."""
from argparse import ArgumentParser
import json
from math import ceil
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[1]
catalog = json.loads((root / 'libraries/helpers/src/commercial/catalog.json').read_bytes())
mix = dict(creator=.50, professional=.30, business=.15, agency=.05)
arpu = sum(catalog['plans'][key]['monthlyCents'] * fraction for key, fraction in mix.items()) / 100
# Monthly USD per node and assumed active equivalents per node.
assumptions = {
    'compute': [24, 500], 'application database': [60.90, 1000],
    'Temporal database': [30.45, 1500], 'Temporal and search': [48, 1200],
    'workers': [24, 350], 'Redis': [12, 1500], 'monitoring': [12, 2000],
}
# R2 Standard new account effective January 2027. Price before credits.
gib_rate = .0185 * 2**30 / 10**9
usage = {
    'storage GiB': [3, gib_rate], 'egress GiB': [6, 0], 'backup GiB': [5, gib_rate],
    'R2 Class A': [500, 4.50 / 1e6], 'R2 Class B': [5000, .36 / 1e6],
    'AI input tokens': [0, .10 / 1e6], 'AI output tokens': [0, .40 / 1e6],
    'AI video seconds': [0, .15], 'HD output minutes': [12, .03],
    'X post reads': [270, .005], 'X standard creates': [27, .015],
    'X URL creates': [3, .20], 'email': [50, .10 / 1000],
    'support minutes': [6, .50],
}
trial_rate, trial_days = .4, catalog['trialDays']
charge_fraction, charge_fixed = .036, .30
target = .70
heavy = {'storage GiB': 30, 'egress GiB': 120, 'AI input tokens': 500000,
         'AI output tokens': 250000, 'AI video seconds': 35 * 60, 'HD output minutes': 300,
         'X post reads': 7200, 'X standard creates': 720, 'X URL creates': 80,
         'R2 Class A': 5000, 'R2 Class B': 100000, 'support minutes': 30}


def scenario(n, overrides=None):
    mrr = arpu * n
    trials = n * trial_rate * trial_days / 30
    active = n + trials
    units = {key: ceil(active / capacity) for key, (_, capacity) in assumptions.items()}
    fixed = {key: units[key]*price for key, (price, _) in assumptions.items()}
    per_user = {k: (overrides or {}).get(k, volume) * rate for k, (volume, rate) in usage.items()}
    paid = {k: n*v for k, v in per_user.items()}
    trial_spend = trials * sum(per_user.values())
    costs = {**fixed, **paid, 'trial exposure': trial_spend,
             'payment fees': mrr*charge_fraction + n*charge_fixed}
    total = sum(costs.values())
    # Recompute percentage fees at the required price, rounding up to cents.
    floor = (sum(fixed.values()) + active*sum(per_user.values()) + n*charge_fixed)
    floor /= n * (1 - target - charge_fraction)
    return dict(paying=n, mrr=round(mrr, 2), arr=round(12*mrr, 2), capacityUnits=units,
                projectedTrialEquivalents=round(trials, 2),
                monthlyExpenses={k: round(v, 2) for k, v in costs.items()},
                total=round(total, 2), costPerPaying=round(total/n, 2),
                requiredArpu=ceil(floor * 100)/100, grossMarginPct=round(100*(1-total/mrr), 2))


def desktop_reference():
    bench = json.loads((root / 'evidence/P20/bench.json').read_bytes())
    size = bench['sqlite_bytes_with_wal']
    return dict(source='evidence/P20/bench.json', sqliteWithWalBytes=size,
                posts=bench['counts']['posts'], workerRssBytes=bench['worker_rss_bytes'],
                tenCopiesStorageUsdBeforeCredits=round(10*size/1e9*.0185, 4))


def build_report():
    sizes = [10, 100, 1000, 10000, 100000]
    return dict(currency='USD', illustrativeOnly=True, catalog=catalog['version'],
                pricingSources='README.md', desktopReferenceOnly=desktop_reference(),
                mix=mix, arpu=round(arpu, 2), targetContribution=target,
                capacityPriceAndActiveCustomers=assumptions, usagePerMonthAndUnitCost=usage,
                feeRate=charge_fraction, feeFixed=charge_fixed, trialStartsPerPayer=trial_rate,
                trialDays=trial_days, heavyOverrides=heavy,
                firstPositiveContribution=next((n for n in range(1, 100001)
                                                if scenario(n)['grossMarginPct'] > 0), None),
                base=[scenario(n) for n in sizes], heavy=[scenario(n, heavy) for n in sizes])


if __name__ == '__main__':
    parser = ArgumentParser()
    parser.add_argument('--check', action='store_true')
    report = build_report()
    output = here / 'scenarios.json'
    content = json.dumps(report, indent=2)+'\n'
    if parser.parse_args().check:
        if output.read_text('utf8') != content:
            raise SystemExit('Stale economics scenarios. Regenerate with model.py.')
    else:
        output.write_bytes(content.encode())
    for base, high in zip(report['base'], report['heavy'], strict=True):
        print(base['paying'], base['mrr'], base['arr'], base['total'], base['costPerPaying'],
              base['grossMarginPct'], high['grossMarginPct'], base['requiredArpu'])
    print('First positive contribution', report['firstPositiveContribution'])
