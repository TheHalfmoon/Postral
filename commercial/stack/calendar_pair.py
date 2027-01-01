"""Exercise a browser drop and verify its resulting Temporal replacement, without a live channel."""
import json
import os
from pathlib import Path
import subprocess

import check as app
from journey import HOST, api, request


def drag(a, b, change, capture):
    from paired import submit, await_workflow
    before='2031-01-08T00:00:00.000Z'
    after='2031-01-07T22:00:00.000Z'
    assert 'threads' in os.environ['EXCLUDE_QUEUE'].split(',')
    row=submit(a[0],'ZoneMove',before,mode='schedule')
    key=row['id']
    assert row['state']=='QUEUE'
    try:
        original=await_workflow(key,'waiting')
        request('/posts/'+key,cookie=b[0],status=404)
        browser=subprocess.run(['node',Path(__file__).with_suffix('.cjs')],input=json.dumps(
            dict(cookie=a[0],key=key)),cwd=app.LAB,timeout=480,stdout=subprocess.PIPE,
            text=True,check=True,env=dict(os.environ,NODE_PATH=str(app.LAB/'node_modules')))
        result=json.loads(browser.stdout)
        assert result=={'riyadh':['Wed 03','Wed 01'],'utc':['Wed 00','Tue 22'],
                        'action':'schedule','put':200,'date':after}
        saved,=api('/posts/'+key,cookie=a[0])['posts']
        assert saved['state']=='QUEUE' and saved['publishDate']==after
        assert app.sql("""SELECT count(*) FROM "Post" WHERE "id"=:'id' AND "organizationId"=:'org'
                       AND "publishDate"=:'due'::timestamp AND state='QUEUE'
                       AND "releaseId" IS NULL AND "releaseURL" IS NULL""",id=key,org=a[1],due=after)=='1'
        assert await_workflow(key,'waiting',original)!=original
        capture('PR-FUNC-1614',before=before,after=after,refreshed=result,replacedTimer=True,foreign=404)
    finally:
        try:
            assert change('DELETE','/posts/'+row['group'],a[0])=={'id':key}
        finally:
            # Do not carry the authenticated route's webpack graph into the
            # independent preview case. Neither source tree is patched.
            app.diagnostics('web')
            app.stop('web')
            app.start('web', [app.BIN/'next','dev','--webpack','-H',HOST,'-p','4200'],
                      lambda: request('/auth/login',port=4200)[0],
                      cwd=app.ROOT/'apps/frontend',timeout=200,
                      env=dict(os.environ,NODE_ENV='development'))
