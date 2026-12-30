"""Generate an immutable pricing insertion from the common public catalog."""
import json
from pathlib import Path

catalog = json.loads((Path(__file__).resolve().parents[2] / 'libraries/helpers/src/commercial/catalog.json').read_bytes())
assert catalog['experimental'] is True and catalog['trialDays'] > 0
assert catalog['trialPlan'] in catalog['plans']
for plan, item in catalog['plans'].items():
    if plan not in ('enterprise', 'community'):
        assert item['monthlyCents'] > 0 and item['limits']['channels'] > 0
        assert all(isinstance(v, int) and v >= 0 for v in item['limits'].values())
# Hex avoids SQL metacharacters and backslash behavior in psql.
encoded = json.dumps(catalog, separators=(',', ':')).encode().hex()
print("INSERT INTO postral.catalog(version,body) SELECT cfg->>'version',cfg FROM "
      "(SELECT convert_from(decode('" + encoded + "','hex'),'UTF8')::jsonb AS cfg) q;")
