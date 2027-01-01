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
    from developer_pair import cli
    start,end='2030-02-03T00:00:00Z','2030-02-04T00:00:00Z'
    channels=cli(keys[0],'channels')
    assert len(channels)==1 and channels[0]['id']=='cw02-disconnected'
    assert cli(keys[1],'channels')==[]
    assert cli(keys[0],'posts',start,end)['total']==0
    fixture=app.LAB/'cli.png'
    fixture.write_bytes(base64.b64decode(PNG))
    media=cli(keys[0],'upload',str(fixture))
    assert media['status']=='ready' and media['path'].startswith(prefix)
    draft,=cli(keys[0],'draft',channels[0]['id'],'threads','2030-02-03T08:15:00Z',
               stdin='CLI draft · مسودة')
    post,=cli(keys[0],'posts',start,end)['posts']
    assert post['id']==draft['postId'] and post['state']=='DRAFT' and post['releaseId'] is None
    assert cli(keys[1],'posts',start,end)['total']==0
    subprocess.run(['node', Path(__file__).with_suffix('.cjs'),'--remove'],
                   input=json.dumps([keys[0],post['id']]), text=True,check=True,timeout=35)
    assert cli(keys[0],'posts',start,end)['total']==0
    print('PASS CLI upload, scoped bilingual draft, SDK deletion and CLI reload')
    capture('PR-FUNC-1628', softDeleted=True, **result['api'])
    capture('PR-FUNC-1629', bytesVerified=path.stat().st_size, **result['sdk'])
