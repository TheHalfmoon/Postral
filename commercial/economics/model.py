"""Synthetic USD monthly scenarios. No market prices, account or service access."""
from pathlib import Path
import json
from math import ceil
from argparse import ArgumentParser

here = Path(__file__).resolve().parent
root = here.parents[1]
catalog = json.loads((root / 'libraries/helpers/src/commercial/catalog.json').read_bytes())
mix = dict(creator=.50, professional=.30, business=.15, agency=.05)
assert abs(sum(mix.values()) - 1) < .00001
arpu = sum(catalog['plans'][key]['monthlyCents'] * fraction for key, fraction in mix.items()) / 100
# Unit prices are engineering sensitivity assumptions, not vendor quotations.
assumptions = {
    'compute': [32, 500], 'application database': [45, 1000],
    'Temporal database': [25, 1500], 'Temporal and search': [45, 1200],
    'workers': [25, 350], 'Redis': [15, 1500], 'monitoring': [15, 2000],
}
usage = {
    'storage GiB': [3, .025], 'egress GiB': [6, .06], 'AI text runs': [20, .015],
    'AI video minutes': [0, .45], 'video processing minutes': [12, .025],
    'provider requests': [300, .002], 'email': [50, .001], 'backup GiB': [5, .015],
    'support minutes': [6, .50],
}
trial_rate, trial_days, charge_fraction, charge_fixed = .4, catalog['trialDays'], .035, .30
heavy = {'storage GiB': 30, 'egress GiB': 120, 'AI text runs': 500,
         'AI video minutes': 35, 'video processing minutes': 300, 'provider requests': 8000,
         'support minutes': 30}
def scenario(n, overrides=None):
    mrr = arpu * n
    trials = n * trial_rate * trial_days / 30
    active = n + trials
    units = {key: ceil(active / capacity) for key, (_, capacity) in assumptions.items()}
    fixed = {key: units[key]*price for key, (price, _) in assumptions.items()}
    per_user = {k: (overrides or {}).get(k, units_per_customer) * rate
                for k, (units_per_customer, rate) in usage.items()}
    paid = {k: n*v for k, v in per_user.items()}
    trial_spend = trials * sum(per_user.values())
    processing = mrr*charge_fraction + n*charge_fixed
    costs = {**fixed, **paid, 'trial exposure': trial_spend, 'payment fees': processing}
    total = sum(costs.values())
    return dict(paying=n, mrr=round(mrr,2), arr=round(12*mrr,2), capacityUnits=units,
                projectedTrialEquivalents=round(trials,2),
                monthlyExpenses={k:round(v,2) for k,v in costs.items()},
                total=round(total,2), costPerPaying=round(total/n,2),
                grossMarginPct=round(100*(1-total/mrr),2))
sizes = [10, 100, 1000, 10000, 100000]
report = dict(currency='USD', illustrativeOnly=True, catalog=catalog['version'], mix=mix, arpu=round(arpu,2),
              capacityPriceAndActiveCustomers=assumptions, usagePerMonthAndUnitCost=usage,
              feeRate=charge_fraction, feeFixed=charge_fixed, trialStartsPerPayer=trial_rate,
              trialDays=trial_days, heavyOverrides=heavy,
              firstPositiveContribution=next((n for n in range(1,100001) if scenario(n)['grossMarginPct']>0),None),
              base=[scenario(n) for n in sizes], heavy=[scenario(n,heavy) for n in sizes])
for base, high in zip(report['base'],report['heavy'],strict=True):
    assert abs(sum(base['monthlyExpenses'].values())-base['total']) < .1
    assert base['mrr']*12 == base['arr'] and high['total'] > base['total']
    print(base['paying'],base['mrr'],base['arr'],base['total'],base['costPerPaying'],base['grossMarginPct'],high['grossMarginPct'])
print('First positive contribution', report['firstPositiveContribution'])
output = here / 'scenarios.json'
content = json.dumps(report,indent=2)+'\n'
parser=ArgumentParser()
parser.add_argument('--check',action='store_true')
if parser.parse_args().check:
    assert output.read_text('utf8') == content
else:
    output.write_bytes(content.encode())
