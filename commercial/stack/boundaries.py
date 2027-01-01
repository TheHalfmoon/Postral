"""Paired HTTP boundaries where the acquired system has no configurable interval or local processor."""
import subprocess
import check as app
from journey import api, request


def feed(a, b, change, capture):
    path='/autopost'
    form=dict(title='RSS',lastUrl='',url='https://192.0.2.42/feed',onSlot=False,syncLast=False,
              active=True,addPicture=False,generateContent=False,integrations=[])
    from pathlib import Path
    if (Path(__file__).parent/'revision').read_text().strip()!='b951c4a4d88371733c160b680253590bb045d373':
        fresh={k:v for k,v in form.items() if k!='lastUrl'}
        fresh['active']=False
        feed_id=api(path,cookie=a[0],body=fresh,status=201)['id']
        saved,=api(path,cookie=a[0])
        assert saved['id']==feed_id and saved['lastUrl']==''
        change('PUT',path+'/'+feed_id,a[0],dict(fresh,lastUrl='https://example.invalid/known'))
        change('PUT',path+'/'+feed_id,a[0],dict(fresh,title='Renamed'))
        saved,=api(path,cookie=a[0])
        assert saved['lastUrl']=='https://example.invalid/known'
        change('DELETE',path+'/'+feed_id,a[0])
        print('PASS optional feed cursor defaults on create and survives unrelated edits')
    created=api(path,cookie=a[0],body=form,status=201)
    key=created['id']
    assert created['active'] and api(path,cookie=b[0])==[]
    script="""const {Connection,Client}=require('@temporalio/client');
    (async()=>{
      const connection=await Connection.connect({address:process.env.TEMPORAL_ADDRESS});
      try {
        const client=new Client({connection,namespace:process.env.TEMPORAL_NAMESPACE});
        const handle=client.workflow.getHandle('autopost-'+process.argv[1]);
        for(let i=0;i<100;i++){
          const info=await handle.describe();
          const events=(await handle.fetchHistory()).events;
          const timers=events.filter(e=>e.timerStartedEventAttributes);
          if(timers.length===1 && info.status.name===process.argv[2]){
            const {startToFireTimeout}=timers[0].timerStartedEventAttributes;
            if(Number(startToFireTimeout.seconds)!==3600) throw Error('Unexpected feed timer');
            return;
          }
          await new Promise(done=>setTimeout(done,100));
        }
        throw Error('Feed timer missing');
      } finally {await connection.close()}
    })().catch(()=>process.exit(1))"""
    def verify(status):
        subprocess.run(['node','-e',script,key,status],cwd=app.ROOT,check=True,timeout=25)
    verify('RUNNING')
    form.update(title='New feed',onSlot=True)
    assert change('PUT',path+'/'+key,a[0],form)==created
    verify('RUNNING')
    paused=api(path+'/'+key+'/active',cookie=a[0],body={'active':False},status=201)
    assert paused['active'] is False
    verify('TERMINATED')
    row,=api(path,cookie=a[0])
    assert row['title']=='New feed' and row['onSlot'] is True and not row['active']
    change('DELETE',path+'/'+key,a[0])
    assert not api(path,cookie=a[0])
    capture('fixedFeed',timerSeconds=3600,timersAfterEdit=1,paused='TERMINATED',deleted=True)


def clipping(a, b, capture):
    base='/clipping'
    url='https://media.example.invalid/clip.mp4'
    # Local storage has no signed processor. Exercise the actual submission refusal.
    request(base,cookie=a[0],body={'url':url,'clips':1},status=503)
    def listing(cookie):
        return api(base+'?page=1',cookie=cookie)['results']
    assert listing(a[0])==[]
    # Persist a processor-started fixture. The application itself detects and handles a stale job.
    app.sql("""INSERT INTO "Clipping" (id,"organizationId",url,integrations,"updatedAt")
               VALUES ('lab-clip',:'org',:'url','[]',now())""",org=a[1],url=url)
    path=base+'/lab-clip'
    assert listing(b[0])==[]
    request(path,cookie=b[0],status=404)
    def inspect(state):
        item=api(path,cookie=a[0])
        entry,=listing(a[0])
        assert item['status']==entry['status']==state
        assert item['id']==entry['id']=='lab-clip'
        assert not item['clips']
        return item
    inspect('analysing')
    app.sql("""UPDATE "Clipping" SET "createdAt"=now()-interval '5 hours' WHERE id='lab-clip'""")
    failure=inspect('failed')
    assert failure['error']=='The clipping never finished'
    assert inspect('failed')==failure
    capture('clipRecovery',submit=503,states=['analysing','failed'],foreign=404,replayStable=True)


def import_asset(a,b,capture):
    import base64
    from sdk_pair import PNG
    from journey import WEB
    created=api('/third-party/reelfarm',cookie=a[0],body={'api':'isolated-media-fixture'},status=201)
    route='/third-party/'+created['id']+'/import'
    data={'items':[{'url':'https://192.0.2.42/image.png?v=2#poster','name':'Poster'}]}
    request(route,cookie=b[0],body=data,status=404)
    item,=api(route,cookie=a[0],body=data,status=201)
    path='/media/'+item['id']+'/status'
    info=api(path,cookie=a[0])
    assert info['id']==item['id'] and info['path']==item['path'] and info['path'].endswith('.png')
    request(path,cookie=b[0],status=404)
    prefix=WEB+'/uploads/'
    assert info['path'].startswith(prefix)
    directory=(app.LAB/'uploads').resolve()
    asset=(directory/info['path'][len(prefix):]).resolve()
    assert asset.is_relative_to(directory) and asset.read_bytes()==base64.b64decode(PNG)
    capture('SRC-f897b1b617',status=info['status'],image='png',bytes=asset.stat().st_size,
            sameStoredReference=True,foreign=[404,404])


def ai_unconfigured(a,diagnostics):
    import json
    import os
    from http.client import HTTPConnection
    from pathlib import Path
    from journey import HOST,WEB
    assert not os.environ.get('OPENAI_API_KEY')
    original=(Path(__file__).parent/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373'
    initial=api('/copilot/credits',cookie=a[0])
    outcomes=[]
    for endpoint in ('agent','chat'):
        conn=HTTPConnection(HOST,3000,timeout=3)
        try:
            conn.request('POST','/copilot/'+endpoint,'{}',{'Cookie':a[0],'Origin':WEB,
                                                            'Content-Type':'application/json'})
            try:
                response=conn.getresponse()
            except TimeoutError:
                assert original
                outcomes.append('timeout')
            else:
                assert not original and response.status==503
                assert json.loads(response.read())=={'code':'AI_UNAVAILABLE'}
                outcomes.append(503)
        finally:
            conn.close()
    assert api('/copilot/credits',cookie=a[0])==initial
    diagnostics['unconfiguredAI']=outcomes
