"""Use the real Temporal worker against one offline, request-checking provider boundary."""
from datetime import datetime,timedelta,timezone
import base64
import json
import os
import subprocess
from http.client import HTTPConnection
from pathlib import Path
import socket
import time

import check as app
from journey import HOST,WEB,api,request


def upload(a,b,kind,fixture=None):
    from sdk_pair import PNG
    if kind=='image':
        data=fixture.read_bytes() if fixture else base64.b64decode(PNG)
        ext='png'
    elif fixture:
        assert kind=='video'
        ext='mp4'
        data=fixture.read_bytes()
    else:
        assert kind=='video'
        ext='mp4'
        path=app.LAB/'synthetic.mp4'
        subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x240:rate=24',
                        '-t','2','-an','-c:v','libx264','-pix_fmt','yuv420p','-threads','1',
                        '-movflags','+faststart',path],check=True,timeout=20)
        details=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',path],
                                                    timeout=10))
        stream,=details['streams']
        assert stream['codec_name']=='h264' and int(stream['nb_frames'])==48
        data=path.read_bytes()
    mime=kind+'/'+ext
    body=(f'--CaseMedia\r\nContent-Disposition: form-data; name="file"; filename="asset.{ext}"\r\n'
          f'Content-Type: {mime}\r\n\r\n').encode()+data+b'\r\n--CaseMedia--\r\n'
    conn=HTTPConnection(HOST,3000,timeout=20)
    try:
        conn.request('POST','/media/upload-simple',body,{'Cookie':a[0],'Origin':WEB,
                     'Content-Type':'multipart/form-data; boundary=CaseMedia'})
        response=conn.getresponse()
        assert response.status==201
        result=json.loads(response.read())
    finally:
        conn.close()
    route='/media/'+result['id']+'/status'
    request(route,cookie=b[0],status=404)
    media=api(route,cookie=a[0])
    url=media['path']
    assert media['status']=='ready' and url.startswith(WEB+'/uploads/') and url.endswith('.'+ext)
    directory=(app.LAB/'uploads').resolve()
    file=(directory/url.removeprefix(WEB+'/uploads/')).resolve()
    assert file.is_relative_to(directory) and file.read_bytes()==data
    return {'id':media['id'],'path':url}


def delivery(a,b,channel,service,await_workflow,capture,diagnostics):
    if not __debug__ or os.getpid()!=1 or os.geteuid()==0 or socket.if_nameindex()!=[(1,'lo')]:
        raise RuntimeError('Requires an unprivileged private network namespace under run.sh')
    assert os.environ['TEMPORAL_ADDRESS']=='127.0.0.1:7233'
    assert os.environ['THREADS_APP_ID']=='pair-app'
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id=:'id' AND "organizationId"=:'org'
                   AND "internalId"='paired-grant' AND "providerIdentifier"='threads'
                   AND "deletedAt" IS NULL AND NOT "refreshNeeded" AND NOT disabled""",id=channel,org=a[1])=='1'
    excluded=os.environ['EXCLUDE_QUEUE'].split(',')
    assert excluded.count('threads')==1
    from channel_pair import CHANNELS,publish
    for queue in {'threads'}|{k.split('-')[0] for k in CHANNELS}:
        excluded.remove(queue)
    log=app.LAB/'paired-delivery'
    invalid=app.LAB/'paired-invalid'
    assert not log.exists() and not invalid.exists()
    driver=Path(__file__).resolve().with_suffix('.cjs')
    env=dict(os.environ,EXCLUDE_QUEUE=','.join(excluded),VK_ID='local-vk',TWITCH_CLIENT_ID='local-chat',
             NEYNAR_SECRET_KEY='offline-neynar',DISCORD_BOT_TOKEN_ID='offline-chat',TELEGRAM_TOKEN='offline-telegram',POSTRAL_CHAT_FIXTURE='1',
             NODE_OPTIONS=os.environ['NODE_OPTIONS']+' --require='+str(driver)
                          +' --require='+str(driver.with_name('channel_pair.cjs')))
    def exercise(kind, reuse=None):
        media=[] if kind=='text' else [reuse or upload(a,b,kind)]
        target={'kind':kind,'url':media[0]['path'] if media else None}
        (app.LAB/'paired-target').write_text(json.dumps(target))
        suffix='' if kind=='text' else '-'+kind
        receipt='paired-receipt'+suffix
        previous=log.read_text().splitlines() if log.exists() else []
        due=(datetime.now(timezone.utc)+timedelta(seconds=8)).strftime('%Y-%m-%dT%H:%M:%S.000Z')
        text='Local only · اختبار'+suffix
        post={'integration':{'id':channel},'settings':{'__type':'threads'},'value':[{'content':text,'image':media}]}
        ticket,=api('/posts',cookie=a[0],body={'date':due,'type':'schedule','tags':[],'shortLink':False,
                                                'posts':[post]},status=201)
        key=ticket['postId']
        path='/posts/'+key
        queued,=api(path,cookie=a[0])['posts']
        assert queued['state']=='QUEUE' and not queued['releaseId'] and queued['publishDate']==due
        run=await_workflow(key,'waiting')
        assert (log.read_text().splitlines() if log.exists() else [])==previous
        request(path,cookie=b[0],status=404)
        for _ in range(100):
            if app.sql("""SELECT state FROM "Post" WHERE id=:'id'""",id=key)!='QUEUE':
                break
            time.sleep(.4)
        published,=api(path,cookie=a[0])['posts']
        if kind=='declined':
            assert published['state']=='ERROR' and published['content']==text
            assert not published['releaseId'] and not published['releaseURL']
            assert await_workflow(key,'completed')==run
            assert app.sql("""SELECT count(*) FROM "Errors" e JOIN "Post" p ON p.id=e."postId"
                           WHERE p.id=:'key' AND e.platform='threads' AND e.message=p.error
                           AND e."createdAt">=p."publishDate" AND p."publishDate"=:'due'::timestamp
                           AND p."releaseId" IS NULL AND p."releaseURL" IS NULL""",key=key,due=due)=='1'
            calls=log.read_text().splitlines()[len(previous):]
            assert calls==['create','status']
            return key,published,text,due,calls
        assert published['state']=='PUBLISHED' and published['content']==text
        assert published['releaseId']==receipt and published['releaseURL']=='https://example.invalid/'+receipt
        assert [row['id'] for row in published['image']]==[row['id'] for row in media]
        assert app.sql("""SELECT count(*) FROM "Post" WHERE "releaseId"=:'receipt'
                       AND "integrationId"=:'channel' AND "publishDate"=:'due'::timestamp
                       AND "updatedAt">="publishDate" """,channel=channel,due=due,receipt=receipt)=='1'
        assert await_workflow(key,'completed')==run
        calls=log.read_text().splitlines()[len(previous):]
        assert calls==['create','status','publish','permalink']
        print('PASS controlled publication',kind)
        return key,published,text,due,calls

    app.stop('orchestrator')
    try:
        app.start('orchestrator',['node','--experimental-require-module','dist/apps/orchestrator/src/main.js'],
                  lambda: api('/health/status',port=3002)['status']=='ok',cwd=app.ROOT/'apps/orchestrator',env=env)
        key,published,text,due,calls=exercise('text')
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
        app.stop('orchestrator')
        app.start('orchestrator',['node','--experimental-require-module','dist/apps/orchestrator/src/main.js'],
                  lambda: api('/health/status',port=3002)['status']=='ok',cwd=app.ROOT/'apps/orchestrator',env=env)
        assert api('/user/self',cookie=a[0])['orgId']==a[1]
        assert api('/posts/'+key,cookie=a[0])['posts']==[published]
        assert api(report,cookie=a[0])==[summary]
        assert api(report,cookie=b[0])==[] and log.read_text().splitlines()==calls
        capture('deliveryRestart',receipt=published['releaseId'],metrics=metrics,foreign=[],providerWrites=1)
        results={}
        for kind in ('image','video'):
            _,post,_,_,events=exercise(kind)
            if kind=='image':
                png,=post['image']
            results[kind]={'receipt':post['releaseId'],'url':post['releaseURL'],'calls':events}
        capture('controlledMedia',transport='offline',provider='threads',results=results,
                media=['png','h264'],videoFrames=48,byteVerified=True)
        video,=post['image']
        _,declined,_,_,events=exercise('declined',{'id':video['id'],'path':video['path']})
        capture('PR-FUNC-1619',media='h264',accepted=results['video'],provider='threads',transport='offline',calls=events,
                states=['QUEUE',declined['state']],receipt=declined['releaseId'],errors=1,retries=0)
        image={'id':png['id'],'path':png['path']}
        (app.LAB/'paired-channel-image').write_text(image['path'])
        clip={'id':video['id'],'path':video['path']}
        (app.LAB/'paired-channel-video').write_text(clip['path'])
        shotfile=app.LAB/'shot.png'
        subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-f','lavfi','-i','testsrc=size=400x300',
                        '-frames:v','1','-threads','1',shotfile],check=True,timeout=15)
        shot=upload(a,b,'image',shotfile)
        (app.LAB/'paired-shot-url').write_text(shot['path'])
        app.stage('recording channels',lambda:publish(a,b,await_workflow,capture,image,clip,shot))
        from content_limits import limits
        app.stage('registered content limits',lambda:limits(
            a,b,image,clip,capture,diagnostics))
    finally:
        if 'orchestrator' in app.PROCESSES:
            app.stop('orchestrator')
        if log.exists():
            print('DELIVERY calls',len(log.read_text().splitlines()))
        service('orchestrator')
        transport=app.LAB/'paired-xrpc'
        if transport.exists():
            print('RECORDER XRPC',transport.read_text().splitlines()[:10])
        if invalid.exists():
            print('RECORDER invalid',invalid.read_text().splitlines()[:10])
            raise AssertionError('Request outside the recording contract')
