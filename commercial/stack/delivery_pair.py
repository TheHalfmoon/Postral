"""Use the real Temporal worker against one offline, request-checking provider boundary."""
from datetime import datetime,timedelta,timezone
import os
from pathlib import Path
import socket
import time

import check as app
from journey import api,request


def delivery(a,b,channel,service,await_workflow,capture):
    if not __debug__ or os.getpid()!=1 or os.geteuid()==0 or socket.if_nameindex()!=[(1,'lo')]:
        raise RuntimeError('Requires an unprivileged private network namespace under run.sh')
    assert os.environ['TEMPORAL_ADDRESS']=='127.0.0.1:7233'
    assert os.environ['THREADS_APP_ID']=='pair-app'
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id=:'id' AND "organizationId"=:'org'
                   AND "internalId"='paired-grant' AND "providerIdentifier"='threads'
                   AND "deletedAt" IS NULL AND NOT "refreshNeeded" AND NOT disabled""",id=channel,org=a[1])=='1'
    excluded=os.environ['EXCLUDE_QUEUE'].split(',')
    assert excluded.count('threads')==1
    excluded.remove('threads')
    log=app.LAB/'paired-delivery'
    assert not log.exists()
    driver=Path(__file__).resolve().with_suffix('.cjs')
    env=dict(os.environ,EXCLUDE_QUEUE=','.join(excluded),NODE_OPTIONS=os.environ['NODE_OPTIONS']+' --require='+str(driver))
    app.stop('orchestrator')
    try:
        app.start('orchestrator',['node','--experimental-require-module','dist/apps/orchestrator/src/main.js'],
                  lambda: api('/health/status',port=3002)['status']=='ok',cwd=app.ROOT/'apps/orchestrator',env=env)
        due=(datetime.now(timezone.utc)+timedelta(seconds=8)).strftime('%Y-%m-%dT%H:%M:%S.000Z')
        text='Local only · اختبار'
        post={'integration':{'id':channel},'settings':{'__type':'threads'},'value':[{'content':text,'image':[]}]}
        ticket,=api('/posts',cookie=a[0],body={'date':due,'type':'schedule','tags':[],'shortLink':False,
                                                'posts':[post]},status=201)
        key=ticket['postId']
        path='/posts/'+key
        queued,=api(path,cookie=a[0])['posts']
        assert queued['state']=='QUEUE' and not queued['releaseId'] and queued['publishDate']==due
        run=await_workflow(key,'waiting')
        assert not log.exists()
        request(path,cookie=b[0],status=404)
        for _ in range(100):
            if app.sql("""SELECT state FROM "Post" WHERE id=:'id'""",id=key)!='QUEUE':
                break
            time.sleep(.4)
        published,=api(path,cookie=a[0])['posts']
        assert published['state']=='PUBLISHED' and published['content']==text
        assert published['releaseId']=='paired-receipt' and published['releaseURL']=='https://example.invalid/paired-receipt'
        assert app.sql("""SELECT count(*) FROM "Post" WHERE "releaseId"='paired-receipt'
                       AND "integrationId"=:'channel' AND "publishDate"=:'due'::timestamp
                       AND "updatedAt">="publishDate" """,channel=channel,due=due)=='1'
        assert await_workflow(key,'completed')==run
        calls=log.read_text().splitlines()
        assert calls==['create','status','publish','permalink']
        report='/analytics/'+channel+'/posts?date=7'
        assert api(report,cookie=b[0])==[]
        summary,=api(report,cookie=a[0])
        assert summary['id']==key and summary['releaseURL']==published['releaseURL']
        assert summary['content']==text and summary['publishDate']==due
        metrics={row['label']:int(row['total']) for row in summary['analytics']}
        assert metrics=={'Views':14,'Likes':0,'Replies':3,'Reposts':1,'Quotes':2}
        assert api(report,cookie=a[0])==[summary]
        assert (app.LAB/'paired-insights').read_text().splitlines()==['paired-receipt']
        capture('controlledDelivery',transport='offline',provider='threads',calls=calls,states=['QUEUE','PUBLISHED'],
                receipt=published['releaseId'],url=published['releaseURL'],foreign=404,workerRetries=0,
                metrics=metrics,providerReads=1)
    finally:
        if 'orchestrator' in app.PROCESSES:
            app.stop('orchestrator')
        if log.exists():
            print('DELIVERY calls',len(log.read_text().splitlines()))
        service('orchestrator')
