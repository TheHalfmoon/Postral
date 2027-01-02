"""Isolated developer clients. No bearer, cookie, prompt or raw diagnostic is exported."""
import json
from http.client import HTTPConnection
from pathlib import Path
import os
import subprocess
import re
import check as app


def commands(capture, diagnostics):
    cwd = app.ROOT/'apps/commands'
    try:
        app.run('build-commands',[app.BIN/'nest','build'],cwd=cwd,timeout=360)
    except subprocess.CalledProcessError:
        # The preserved demo references a removed graph method. Use only the
        # emitted JS for unaffected commands and record this reference defect.
        assert (cwd/'dist/apps/commands/src/main.js').is_file()
        assert (Path(__file__).parent/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373'
        log=(app.LAB/'build-commands.log').read_text(errors='replace')
        assert 'TS2339' in log and 'createGraph' in log
        print('REFERENCE command build TS2339 createGraph, exercising emitted JavaScript')
    main = 'dist/apps/commands/src/main.js'
    def run(command):
        result=subprocess.run(['node','--experimental-require-module',main,command],
                              capture_output=True,cwd=cwd,timeout=75)
        output=(result.stdout+result.stderr).decode(errors='replace')
        print('command',command,'exit',result.returncode,'lines',len(output.splitlines()))
        if result.returncode:
            errors=re.findall(r"(?:Cannot find module '([@./\w-]+)'|([A-Za-z]+Error)|([\w]+Service)|ERR_([A-Z_]+))",output)
            print('categories',sorted(set(''.join(x) for x in errors))[:10])
        return result.returncode, output
    status, help_text=run('--help')
    names=['config:check','refresh','run:agent']
    if (Path(__file__).parent/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373':
        # Report the actual boot failure separately. A failed original
        # configuration command is never counted as a paired success.
        for code, text in [(status, help_text),run('config:check')]:
            assert code==1 and 'TemporalService' in text and 'NotificationService' in text
        diagnostics['originalCli']='TS2339 and missing TemporalService'
        return
    assert status==0 and all(name in help_text for name in names)
    status, output=run('config:check')
    issues=output.count('Configuration issue:')
    assert status==0 and 'Configuration check complete' in output
    assert ('no issues found' in output) == (issues==0)
    # The historical demo executes a graph without asking. Never start it.
    if (Path(__file__).parent/'revision').read_text().strip()!='b951c4a4d88371733c160b680253590bb045d373':
        code, output=run('run:agent')
        assert code==1 and 'Remote research requires explicit consent' in output
        diagnostics['researchRefused']=True
    diagnostics['candidateCli']=dict(commands=names,configurationExit=status,issueCount=issues)


def cli(token,*args,stdin='',expected=0):
    binary=Path(__file__).parent/'customer/node_modules/.bin/postral'
    status=401 if expected==3 else 201 if args[0] in ('draft','upload') else 200
    if os.environ.get('POSTRAL_CLOUD_PREVIEW')=='1':
        binary=Path.home()/'customer/node_modules/.bin/postral'
    process=subprocess.run([binary,*args],input=stdin,text=True,capture_output=True,
                           timeout=35,env={'PATH':os.environ['PATH'],'POSTRAL_ACCESS_TOKEN':token,
                                           'NODE_OPTIONS':'--require='+str(Path(__file__).with_name('cli-status.cjs')),
                                           'EXPECT_HTTP':str(status),
                                           'POSTRAL_API_ORIGIN':'http://127.0.0.1:3000'})
    assert process.returncode==expected and token not in process.stdout+process.stderr
    if expected==0:
        return json.loads(process.stdout)
    assert process.stderr.strip()=='Postral HTTP 401' and not process.stdout


def authorized_clients(token,expected):
    # The same OAuth grant must fail closed at each transport after revocation.
    conn=HTTPConnection('127.0.0.1',3000,timeout=20)
    try:
        conn.request('GET','/public/v1/integrations',headers={'Authorization':token})
        response=conn.getresponse()
        assert response.status==expected
        if expected==200:
            assert json.loads(response.read())==[]
    finally:
        conn.close()
    subprocess.run(['node',Path(__file__).with_name('sdk_pair.cjs'),'--grant'],
                   input=json.dumps([token,expected]),text=True,timeout=35,check=True)
    observed=cli(token,'channels',expected=0 if expected==200 else 3)
    if expected==200:
        assert observed==[]
    print('PASS OAuth API SDK and independent CLI',expected)


def open_mcp(token):
    headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream',
             'Authorization':'Bearer '+token}
    def rpc(method,params,i,expected=200):
        request={'jsonrpc':'2.0','method':method,'params':params}
        if i is not None:
            request['id']=i
        conn=HTTPConnection('127.0.0.1',3000,timeout=20)
        try:
            conn.request('POST','/mcp',json.dumps(request),headers)
            response=conn.getresponse()
            print('MCP',method,response.status)
            assert response.status==expected
            if expected!=200:
                return
            session=response.getheader('Mcp-Session-Id')
            if session:
                headers['Mcp-Session-Id']=session
            if 'text/event-stream' in response.getheader('Content-Type',''):
                for line in response:
                    if line.startswith(b'data:'):
                        value=json.loads(line[5:])
                        if value.get('id')==i:
                            return value['result']
                raise ValueError('MCP result missing')
            value=json.loads(response.read())
            assert value['id']==i
            return value['result']
        finally:
            conn.close()
    init=rpc('initialize',dict(protocolVersion='2025-03-26',capabilities={},
                              clientInfo=dict(name='isolated',version='1.0')),1)
    assert 'tools' in init['capabilities']
    headers['MCP-Protocol-Version']=init['protocolVersion']
    rpc('notifications/initialized',{},None,202)
    tools=rpc('tools/list',{},2)['tools']
    names=sorted(t['name'] for t in tools)
    return rpc,init,names


def settings_probe(token,org):
    """Read the real v1 schema of every registered integration under one scoped grant."""
    from content_limits import LIMITS
    from journey import HOST
    def get(key,expected):
        conn=HTTPConnection(HOST,3000,timeout=20)
        try:
            conn.request('GET','/public/v1/integration-settings/'+key,headers={'Authorization':token})
            response=conn.getresponse()
            assert response.status==expected,(key,response.status)
            return json.loads(response.read())
        finally:
            conn.close()
    def snapshot():
        return app.sql("""SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM "Integration" i
            WHERE id LIKE 'schema-case-%' AND "organizationId"=:'org'""",org=org)
    app.sql("""INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",
        type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
        SELECT 'schema-case-'||p,p,:'org',p,p,'social','sentinel-only',false,false,false,'[]'
        FROM jsonb_array_elements_text(:'names'::jsonb) AS providers(p)""",
        names=json.dumps(list(LIMITS)),org=org)
    before=snapshot()
    assert len(json.loads(before))==len(LIMITS)
    records={}
    for provider,limit in LIMITS.items():
        raw=get('schema-case-'+provider,200)
        assert set(raw)=={'output'} and 'sentinel-only' not in json.dumps(raw)
        out=raw['output']
        assert out['maxLength']==limit and isinstance(out['rules'],str),provider
        assert isinstance(out['tools'],list)
        schema=out['settings']
        assert schema=='No additional settings required' or isinstance(schema,dict),provider
        props=schema.get('properties',{}) if isinstance(schema,dict) else {}
        records[provider]=dict(maxLength=limit,fields=sorted(props),
            required=sorted(schema.get('required',[])) if isinstance(schema,dict) else [],
            tools=sorted(t['methodName'] for t in out['tools']),rules=bool(out['rules']))
        print('SCHEMA',provider,len(props),len(out['tools']))
    assert snapshot()==before
    def withdrawn(capture):
        for provider in LIMITS:
            get('schema-case-'+provider,401)
        assert snapshot()==before
        app.sql("""DELETE FROM "Integration" WHERE id LIKE 'schema-case-%' AND "organizationId"=:'org'""",org=org)
        capture('scopedSettings',schemas=records,authorized=200,withdrawn=401,unchanged=True)
    return withdrawn


def mutations(token,org):
    from journey import WEB, HOST
    def send(method,path,expected,body=None):
        conn=HTTPConnection(HOST,3000,timeout=15)
        try:
            conn.request(method,'/public/v1'+path,json.dumps(body) if body else None,
                         headers={'Authorization':token,'Content-Type':'application/json'})
            response=conn.getresponse()
            assert response.status==expected,response.status
            return json.loads(response.read()) if expected!=401 else None
        finally:
            conn.close()
    def redis(*args):
        return subprocess.check_output(['redis-cli','-h',HOST,'--raw',*args],
            stderr=subprocess.DEVNULL,timeout=5).strip()
    link='/integrations/connect'
    payload={'integration':'threads'}
    issued=send('POST',link,201,payload)
    prefix=WEB+'/integrations/connect/'
    assert set(issued)=={'url'} and issued['url'].startswith(prefix)
    code=issued['url'][len(prefix):]
    assert re.fullmatch('[a-f0-9]{64}',code)
    key='connectLink:'+code
    assert json.loads(redis('GET',key))==dict(org=org,integration='threads',allowMultiple=False)
    assert 0<int(redis('TTL',key))<=3600
    assert redis('DEL',key)==b'1'
    extra,=cli(token,'draft','cli-linked','threads','2030-04-08T12:00:00Z',stdin='Remove this draft')
    post=extra['postId']
    def count(post,removed):
        return app.sql("""SELECT count(*) FROM "Post" WHERE id=:'post' AND "organizationId"=:'org'
          AND ("deletedAt" IS NOT NULL)=:'removed'::boolean AND "releaseId" IS NULL""",
          post=post,org=org,removed=str(removed))=='1'
    assert count(post,False)
    assert send('DELETE','/posts/'+post,200)==dict(id=post)
    assert count(post,True)
    def group(item):
        return app.sql("""SELECT "group" FROM "Post" WHERE id=:'post' AND "organizationId"=:'org' """,
                       post=item,org=org)
    separate,=cli(token,'draft','cli-linked','threads','2030-04-09T12:00:00Z',stdin='Delete by group')
    item=separate['postId']
    assert count(item,False)
    assert send('DELETE','/posts/group/'+group(item),200)==dict(id=item)
    assert count(item,True)
    # RC5 scoped v1 lifecycle coverage: find-slot, settings, status, release-id, tool trigger, delete channel
    slot = send('GET', '/find-slot/cli-linked', 200)
    assert isinstance(slot.get('date'), str) and 'T' in slot['date']
    lc_draft,=cli(token,'draft','cli-linked','threads','2030-04-10T12:00:00Z',stdin='Lifecycle v1 draft')
    lc_id=lc_draft['postId']
    send('PUT', '/posts/'+lc_id+'/settings', 200, {'settings': {'__type': 'threads', 'made_with_ai': True}})
    assert json.loads(app.sql("""SELECT settings FROM "Post" WHERE id=:'id' AND "organizationId"=:'org'""",id=lc_id,org=org)).get('made_with_ai') is True
    app.sql("""UPDATE "Post" SET state='QUEUE' WHERE id=:'id' AND "organizationId"=:'org'""",id=lc_id,org=org)
    send('PUT', '/posts/'+lc_id+'/status', 200, {'status': 'draft'})
    assert app.sql("""SELECT state FROM "Post" WHERE id=:'id' AND "organizationId"=:'org'""",id=lc_id,org=org) == 'DRAFT'
    app.sql("""UPDATE "Post" SET "releaseId"='missing' WHERE id=:'id' AND "organizationId"=:'org'""",id=lc_id,org=org)
    rel_out = send('PUT', '/posts/'+lc_id+'/release-id', 200, {'releaseId': 'rel-rc5-1'})
    assert rel_out.get('releaseId') == 'rel-rc5-1'
    trigger_miss = send('POST', '/integration-trigger/cli-linked', 404, {'methodName': 'nonexistentTool', 'data': {}})
    assert trigger_miss.get('msg') == 'Tool not found'
    app.sql("""INSERT INTO "Integration"
        (id,name,"organizationId","internalId","providerIdentifier",type,token,disabled,"refreshNeeded")
        VALUES ('cli-disposable','Disposable',:'org','cli-disp','threads','social','',false,true)""",org=org)
    listed = send('GET', '/integrations', 200)
    disp_row, = [x for x in listed if x['id'] == 'cli-disposable']
    assert disp_row.get('reconnectSuggested') is False
    send('DELETE', '/integrations/cli-disposable', 200)
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id='cli-disposable' AND "organizationId"=:'org' AND "deletedAt" IS NOT NULL""",org=org) == '1'
    send('DELETE', '/posts/'+lc_id, 200)
    assert app.sql("""SELECT count(*) FROM "Post" WHERE id=:'id' AND "organizationId"=:'org' AND "deletedAt" IS NOT NULL AND "releaseId"='rel-rc5-1'""",id=lc_id,org=org) == '1'
    app.sql("""DELETE FROM "Post" WHERE id=:'id' AND "organizationId"=:'org';
               DELETE FROM "Integration" WHERE id='cli-disposable' AND "organizationId"=:'org'""",id=lc_id,org=org)
    def withdrawn(kept,capture):
        before=redis('--scan','--pattern','connectLink:*')
        send('POST',link,401,payload)
        send('DELETE','/posts/'+kept,401)
        send('DELETE','/posts/group/'+group(kept),401)
        send('GET','/find-slot/cli-linked',401)
        send('PUT','/posts/'+kept+'/settings',401,{'settings':{'__type':'threads'}})
        send('PUT','/posts/'+kept+'/status',401,{'status':'draft'})
        send('PUT','/posts/'+kept+'/release-id',401,{'releaseId':'rel-denied'})
        send('POST','/integration-trigger/cli-linked',401,{'methodName':'nonexistentTool','data':{}})
        send('DELETE','/integrations/cli-linked',401)
        assert count(kept,False) and count(post,True)
        assert before==redis('--scan','--pattern','connectLink:*')
        capture('scopedMutations',link=201,expiring=True,removed=200,group=200,softDeleted=True,revoked=[401,401,401])
        capture('scopedV1Lifecycle',findSlot=200,settings=200,status=200,releaseId='rel-rc5-1',
                triggerUnknown=404,deleteChannel=200,reconnectFlag=False,revoked=[401]*6)
    return withdrawn


def mcp(token,org):
    import base64
    from sdk_pair import PNG
    authorized_clients(token,200)
    app.sql("""INSERT INTO "Integration"
        (id,name,"organizationId","internalId","providerIdentifier",type,token,disabled)
        VALUES ('cli-linked','Fixture',:'org','cli-test','threads','social','',true)""",org=org)
    assert cli(token,'clips','1')['results']==[]
    app.sql("""INSERT INTO "Clipping" (id,"organizationId",url,integrations,"updatedAt")
               VALUES ('cli-clip',:'org','https://media.example.invalid/cli.mp4','[]',now())""",org=org)
    listing,=cli(token,'clips','1')['results']
    detail=cli(token,'clip','cli-clip')
    assert listing['id']==detail['id']=='cli-clip' and not detail['clips']
    assert listing['status']==detail['status']=='analysing'
    channels=cli(token,'channels')
    assert channels==[dict(id='cli-linked',identifier='threads',name='Fixture',disabled=True)]
    app.sql("""UPDATE "Integration" SET disabled=false,"internalId"='913',token='analytics-fixture'
               WHERE id='cli-linked' AND "organizationId"=:'org' """,org=org)
    weekly,=cli(token,'analytics','cli-linked','7')
    assert weekly['label']=='Views' and weekly['total']=='16'
    assert [x['total'] for x in weekly['data']]==[5,11]
    assert cli(token,'analytics','cli-linked','1')==[]
    app.sql("""UPDATE "Integration" SET disabled=true,"internalId"='cli-test',token=''
               WHERE id='cli-linked' AND "organizationId"=:'org' """,org=org)
    fixture=app.LAB/'scoped.png'
    fixture.write_bytes(base64.b64decode(PNG))
    uploaded=cli(token,'upload',str(fixture))
    assert uploaded['status']=='ready'
    assert cli(token,'connected')=={'connected':True}
    profile=cli(token,'me')
    assert profile['organization']['id']==org and profile['user']['id']
    assert profile['user']['id']==app.sql("""SELECT id FROM "User" WHERE email='cw02-b@example.invalid'""")
    assert cli(token,'groups')==[]
    app.sql("""INSERT INTO "Customer" (id,name,"orgId","updatedAt","deletedAt") VALUES
        ('cli-team','Local',:'org',now(),NULL),('cli-retired','Former',:'org',now(),now())""",org=org)
    assert cli(token,'groups')==[{'id':'cli-team','name':'Local'}]
    library=cli(token,'media','1')
    entry,=[r for r in library['results'] if r['id']==uploaded['id']]
    assert entry['path']==uploaded['path']
    state=cli(token,'media-status',uploaded['id'])
    assert state=={k:uploaded[k] for k in ('id','status','path')}
    created,=cli(token,'draft','cli-linked','threads','2030-03-15T12:00:00Z',stdin='Scoped draft')
    read=('posts','2030-03-15T00:00:00Z','2030-03-16T00:00:00Z')
    row,=cli(token,*read)['posts']
    assert row['state']=='DRAFT' and row['id']==created['postId'] and row['content']=='Scoped draft'
    def effects():
        return app.sql("""SELECT
               (SELECT count(*) FROM "Media" WHERE "organizationId"=:'org'),
               (SELECT count(*) FROM "Post" WHERE "organizationId"=:'org'),
               (SELECT count(*) FROM "Media" WHERE "organizationId"=:'org' AND id=:'media' AND path=:'path'),
               (SELECT count(*) FROM "Post" WHERE "organizationId"=:'org' AND id=:'post'
                  AND "integrationId"='cli-linked' AND "releaseId" IS NULL AND state='DRAFT')""",
               org=org,media=uploaded['id'],path=uploaded['path'],post=row['id'])
    assert cli(token,'missing',row['id'])==[]
    assert cli(token,'post-analytics',row['id'],'7')==[]
    app.sql("""INSERT INTO "Notifications"(id,"organizationId",content,"createdAt","updatedAt")
               SELECT 'inbox-'||i,:'org','Alert '||i,timestamp '2099-01-01'+i*interval '1 minute',now()
               FROM generate_series(1,101) i""",org=org)
    first,last=[cli(token,'notifications',page) for page in ['0','1']]
    assert first['page']==0 and first['limit']==100 and first['hasMore'] and first['total']>=101
    assert last['page']==1 and last['total']==first['total']
    assert [n['id'] for n in first['notifications']]==['inbox-'+str(i) for i in range(101,1,-1)]
    assert last['notifications'][0]['content']=='Alert 1'
    from postral import Client, PostralError
    reader=Client('http://127.0.0.1:3000',token)
    def python_reads():
        account=reader.me()
        assert account['organization']['id']==org and account['user']['id']==profile['user']['id']
        assert reader.groups()==[{'id':'cli-team','name':'Local'}]
        channel,=reader.channels()
        assert channel['id']=='cli-linked' and channel['identifier']=='threads'
        assert reader.settings('cli-linked')['output']['maxLength']==500
        assert [n['id'] for n in reader.notifications()['notifications']]==[n['id'] for n in first['notifications']]
        assert reader.post_analytics(row['id'])==[]
    python_reads()
    withdrawn=mutations(token,org)
    saved=effects()
    assert saved.endswith('|1|1')
    rpc,init,names=open_mcp(token)
    assert 'integrationList' in names
    args=dict(name='integrationList',arguments={})
    result=rpc('tools/call',args,3)
    assert not result.get('isError')
    body=result.get('structuredContent') or json.loads(result['content'][0]['text'])
    item,=body['output']
    assert item['id']=='cli-linked' and item['platform']=='threads' and item['name']=='Fixture'
    assert isinstance(item['reconnectSuggested'],bool) and isinstance(item['picture'],str)
    assert cli(token,'settings','cli-linked')['output']['maxLength']==500
    settings_revoked=settings_probe(token,org)
    def revoked(capture):
        for read_sdk in (reader.me,reader.groups,reader.channels,lambda:reader.settings('cli-linked'),
                         reader.notifications,lambda:reader.post_analytics(row['id'])):
            try:
                read_sdk()
            except PostralError as error:
                assert error.status==401
            else:
                raise AssertionError('Python grant remained active')
        capture('pythonReads',profile=True,group=True,channel='threads',limit=500,pageSize=100,metrics=[],denied=6)
        settings_revoked(capture)
        cli(token,'notifications','0',expected=3)
        cli(token,'settings','cli-linked',expected=3)
        cli(token,'missing',row['id'],expected=3)
        cli(token,'post-analytics',row['id'],'7',expected=3)
        assert app.sql("""SELECT count(*) FROM "Notifications" WHERE "organizationId"=:'org'
                   AND id LIKE 'inbox-%' AND "deletedAt" IS NULL """,org=org)=='101'
        app.sql("""DELETE FROM "Notifications" WHERE "organizationId"=:'org' AND id LIKE 'inbox-%' """,org=org)
        capture('scopedReads',alerts=101,pages=[0,1],threadsLimit=500,draftMetrics=[],draftMissing=[],revoked=401)
        rpc('tools/call',args,4,401)
        authorized_clients(token,401)
        withdrawn(row['id'],capture)
        cli(token,'analytics','cli-linked','7',expected=3)
        cli(token,'upload',str(fixture),expected=3)
        cli(token,'draft','cli-linked','threads','2030-03-15T12:00:00Z',stdin='Denied',expected=3)
        cli(token,*read,expected=3)
        for cli_args in [('me',),('connected',),('groups',),('media','1'),('media-status',uploaded['id'])]:
            cli(token,*cli_args,expected=3)
        cli(token,'clips','1',expected=3)
        cli(token,'clip','cli-clip',expected=3)
        assert app.sql("""SELECT status FROM "Clipping" WHERE id='cli-clip' AND "organizationId"=:'org' """,org=org)=='analysing'
        app.sql("""DELETE FROM "Clipping" WHERE id='cli-clip' AND "organizationId"=:'org' """,org=org)
        capture('scopedClips',listCount=1,detail='analysing',changed=False,revoked=401)
        assert effects()==saved
        assert app.sql("""SELECT count(*) FROM "Customer" WHERE "orgId"=:'org' AND "deletedAt" IS NULL""",org=org)=='1'
        app.sql("""DELETE FROM "Customer" WHERE "orgId"=:'org' AND id IN ('cli-team','cli-retired')""",org=org)
        capture('scopedLibrary',workspace=True,user=True,connected=True,groups=['Local'],media='ready',samePath=True,revoked=401)
        print('PASS scoped client grant, channel, media, draft and revocation with unchanged tenant counts')
        app.sql("""UPDATE "Post" SET "deletedAt"=now() WHERE id=:'post' AND "organizationId"=:'org';
                   UPDATE "Integration" SET "deletedAt"=now() WHERE id='cli-linked' AND "organizationId"=:'org' """,
                post=row['id'],org=org)
        capture('PR-FUNC-1631',protocol=init['protocolVersion'],tools=names,
                scopedChannels=[item['id']],revoked=401)
    return revoked
