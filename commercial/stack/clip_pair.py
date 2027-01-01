"""Full retained workflow with synthetic speech and model responses, real FFmpeg output."""
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from unittest.mock import patch
import check as app
from journey import WEB,api,request


def clip(a,b,service,capture):
    assert __debug__ and os.getpid()==1 and os.geteuid()!=0 and socket.if_nameindex()==[(1,'lo')]
    lab=app.LAB/'clip-lab'
    lab.mkdir()
    source=lab/'sample.mp4'
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-f','lavfi','-i','testsrc2=size=90x160:rate=5',
                    '-f','lavfi','-i','sine=frequency=330','-t','15','-c:a','aac','-c:v','libx264',
                    '-pix_fmt','yuv420p','-threads','1',source],check=True,timeout=20)
    from delivery_pair import upload
    asset=upload(a,b,'video',source)
    name=Path(asset['path']).name
    assert (app.LAB/'uploads'/asset['path'].removeprefix(WEB+'/uploads/')).read_bytes()==source.read_bytes()
    (lab/'input').write_text(name)
    (lab/name).write_bytes(source.read_bytes())
    options=os.environ['NODE_OPTIONS']+' --require='+str(Path(__file__).with_suffix('.cjs'))
    def boot():
        for role in ['orchestrator','backend']:
            if role in app.PROCESSES:
                app.stop(role)
        for role in ['backend','orchestrator']:
            service(role)
    temporary=False
    try:
        with patch.dict(os.environ,NODE_OPTIONS=options):
            boot()
        data={'url':asset['path'],'clips':1,'fit':'crop'}
        def usage(owner):
            return tuple(map(int,app.sql("""SELECT count(*),coalesce(sum(credits),0) FROM "Credits"
                WHERE "organizationId"=:'org' AND type='clipping_minutes'""",org=owner[1]).split('|')))
        before,foreign=usage(a),usage(b)
        request('/clipping',cookie=b[0],body=data,status=400)
        # Preserve the trial refusal, then exercise a nontrial synthetic
        # organization in this disposable PostgreSQL instance. No merchant.
        request('/clipping',cookie=a[0],body=data,status=406)
        assert app.sql("""UPDATE "Organization" SET "isTrailing"=false WHERE id=:'org'
                AND "isTrailing" AND name='Postral test a' RETURNING id""",org=a[1])==a[1]
        temporary=True
        assert usage(a)==before and usage(b)==foreign
        key=api('/clipping',cookie=a[0],body=data,status=201)['id']
        uri='/clipping/'+key
        request('/clipping',cookie=a[0],body=data,status=429)
        request(uri,cookie=b[0],status=404)
        seen=set()
        for _ in range(100):
            item=api(uri,cookie=a[0])
            state=item['status']
            if state not in seen:
                print('CLIP state',state)
                seen.add(state)
            row,=[r for r in api('/clipping?page=1',cookie=a[0])['results'] if r['id']==key]
            if state in ('completed','failed'):
                assert row['status']==state
                break
            if state=='analysing' and row['status']=='analysing':
                seen.add('listed')
            time.sleep(.5)
        assert {'analysing','listed','rendering','completed'}<=seen
        result,=item['clips']
        assert result['status']=='completed' and result['mediaId'] and item['duration']==15
        assert [result['start'],result['end']]==[1,13]
        assert usage(a)==(before[0]+1,before[1]+1) and usage(b)==foreign
        assert app.sql("""SELECT count(*) FROM "Clipping" c JOIN "Credits" u ON u.id=c."creditsId"
                WHERE c.id=:'key' AND c."organizationId"=:'org' AND u."organizationId"=:'org'
                AND u.id=c.id AND u.type='clipping_minutes' AND u.credits=1""",key=key,org=a[1])=='1'
        for key,codec in [('path','h264'),('thumbnail','mjpeg')]:
            file=lab/Path(result[key]).name
            subprocess.run(['ffmpeg','-nostdin','-xerror','-loglevel','error','-i',file,
                            '-map','0','-f','null','-'],check=True,timeout=25)
            stream=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-select_streams','v:0',
                    '-show_streams','-of','json',file],timeout=10))['streams'][0]
            assert (stream['codec_name'],stream['width'],stream['height'])==(codec,1080,1920)
            if key=='path':
                assert abs(float(stream['duration'])-12)<.1
        assert app.sql("""SELECT count(*) FROM "Media" WHERE "organizationId"=:'org' AND path=:'url'
                     AND thumbnail=:'thumb'""",org=a[1],url=result['path'],thumb=result['thumbnail'])=='1'
        assert api(uri,cookie=a[0])==item
        assert api('/clipping?page=1',cookie=b[0])['results']==[]
        assert (lab/'calls').read_text().splitlines()==['ingest','poll-ingest','speech','selection','clip',
                                                       'poll-clip','clip','poll-clip']
        capture('SRC-e836a030de',sourceSeconds=15,outputSeconds=12,size=[1080,1920],thumbnail='mjpeg',
                states=['analysing','rendering','completed'],renderRetries=1,foreign=404,mediaRows=1,
                failedStaleJob='clipRecovery',concurrent=429,trial=406,chargedMinutes=1,fullDecode=True)
    finally:
        if temporary:
            app.sql("""UPDATE "Organization" SET "isTrailing"=true WHERE id=:'org'
                AND name='Postral test a'""",org=a[1])
        if (lab/'calls').exists():
            print('CLIP calls',(lab/'calls').read_text().splitlines())
        boot()
