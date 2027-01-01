"""Execute each checkout's SDK against its own running public API in the paired lab."""
import base64
import json
from pathlib import Path
import subprocess

import check as app
from journey import WEB

PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='


def sdk_pair(a, b, capture):
    keys = [app.sql("""SELECT "apiKey" FROM "Organization" WHERE id=:'org'""", org=org)
            for _, org in (a, b)]
    assert all(keys) and keys[0] != keys[1]
    # Keys travel only on stdin. Keep random identifiers out of parity artifacts.
    result = json.loads(subprocess.check_output(
        ['node', Path(__file__).with_suffix('.cjs')], cwd=app.ROOT, timeout=60,
        input=json.dumps([*keys, PNG]), text=True))
    assert app.sql("""SELECT count(*) FROM "Post"
                      WHERE id=:'id' AND "organizationId"=:'org' AND "deletedAt" IS NOT NULL
                        AND state='DRAFT' AND "releaseId" IS NULL AND "releaseURL" IS NULL""",
                   id=result['id'], org=a[1]) == '1'
    assert app.sql("""SELECT count(*) FROM "Media"
                      WHERE id=:'id' AND "organizationId"=:'org' AND path=:'path'""",
                   id=result['mediaId'], org=a[1], path=result['mediaPath']) == '1'
    prefix = WEB + '/uploads/'
    assert result['mediaPath'].startswith(prefix)
    directory = (app.LAB / 'uploads').resolve()
    path = (directory / result['mediaPath'][len(prefix):]).resolve()
    assert path.is_relative_to(directory) and path.read_bytes() == base64.b64decode(PNG)
    capture('PR-FUNC-1628', softDeleted=True, **result['api'])
    capture('PR-FUNC-1629', bytesVerified=path.stat().st_size, **result['sdk'])
