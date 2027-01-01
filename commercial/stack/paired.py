"""P05 black-box cases. This driver lives outside either application's source tree."""
import json
import os
from pathlib import Path
import secrets
import sys
import traceback
from http.client import HTTPConnection

import check as app
from post_metrics import metrics
from sdk_pair import sdk_pair
from journey import HOST, WEB, api, request, mailbox, owner, draft

HERE = Path(__file__).resolve().parent
observations = {}


def capture(key, **values):
    assert key not in observations
    observations[key] = values
    print("OBSERVED", key)


def service(name):
    ready = (lambda: api('/auth/can-register')['register']) if name == 'backend' else (
        lambda: api('/health/status', port=3002)['status'] == 'ok')
    app.start(name, ['node', '--experimental-require-module', f'dist/apps/{name}/src/main.js'],
              ready, cwd=app.ROOT / 'apps' / name,
              env=dict(os.environ,NODE_OPTIONS=os.environ['NODE_OPTIONS']+' --require='+str(HERE/'paired-origin.cjs'))
              if name=='backend' else None)


def change(method, path, cookie, body=None):
    conn = HTTPConnection(HOST, 3000, timeout=15)
    try:
        conn.request(method, path, json.dumps(body) if body else None, {
            'Cookie': cookie, 'Origin': WEB, 'Content-Type': 'application/json'})
        response = conn.getresponse()
        raw = response.read()
        assert response.status == 200, response.status
        return json.loads(raw) if raw else None
    finally:
        conn.close()


def restart():
    app.stop('orchestrator')
    app.stop('backend')
    app.run('postgres-restart', ['pg_ctl', '-D', app.LAB/'db', '-l', app.LAB/'postgres-server.log',
                                 '-m', 'fast', '-w', 'restart'])
    service('backend')
    service('orchestrator')


def records(a, b):
    cookie, org = a
    other = b[0]
    assert not api('/sets', cookie=cookie)
    item = {'name': 'Example', 'content': 'Hello مرحبا'}
    key = api('/sets', cookie=cookie, body=item, status=201)['id']
    first, = api('/sets', cookie=cookie)
    assert first['id'] == key and first['content'] == item['content']
    assert not api('/sets', cookie=other)
    updated = dict(item, id=key, name='After', content='معدل')
    change('PUT', '/sets', cookie, updated)
    second, = api('/sets', cookie=cookie)
    assert all(second[k] == v for k,v in updated.items())
    change('DELETE', '/sets/'+key, cookie)
    assert not api('/sets', cookie=cookie)
    assert app.sql('SELECT count(*) FROM "Sets" WHERE "organizationId"=:\'org\';',org=org) == '0'
    capture('SRC-df133cdb7f', created=first['content'], updated=second['content'],
            statuses=[201,200,200], foreignCount=0, remaining=0)


def signatures(a,b):
    cookie = a[0]
    default = '/signatures/default'
    assert api(default, cookie=cookie) == {}
    key = api('/signatures', cookie=cookie, body={'content':'Hello','autoAdd':True}, status=201)['id']
    assert api(default,cookie=cookie)['id'] == key
    assert api(default,cookie=b[0]) == {}
    change('PUT','/signatures/'+key,cookie,{'content':'مرحبا','autoAdd':True})
    saved = api(default,cookie=cookie)
    assert saved['id']==key and saved['content']=='مرحبا' and saved['autoAdd']
    change('DELETE','/signatures/'+key,cookie)
    assert api(default,cookie=cookie)=={}
    capture('SRC-a2eff5cb74', empty={}, assigned=True, updated=saved['content'], foreign={}, deleted=True)


def notifications(a,b):
    cookie,org=a
    path='/notifications'
    assert api(path,cookie=cookie)=={'total':0}
    app.sql("""INSERT INTO "Notifications" (id,"organizationId",content,"updatedAt")
               VALUES ('sample',:'org','Synthetic outcome',now())""",org=org)
    assert api(path,cookie=cookie)=={'total':1}
    assert api(path,cookie=b[0])=={'total':0}
    openings=[]
    for _ in range(2):
        result=api(path+'/list',cookie=cookie)
        item,=result['notifications']
        assert item['content']=='Synthetic outcome'
        openings.append((item['createdAt'],result['lastReadNotifications']))
        assert api(path,cookie=cookie)=={'total':0}
    assert openings[0][0]==openings[1][0] and openings[0][1]<openings[0][0]<=openings[1][1]
    capture('SRC-e0b0b4253d',counts=[0,1,0,0],reopened=True,content=item['content'],foreignCount=0)


def draft_values():
    result=json.loads(app.sql("""SELECT json_build_object('settings',settings::json,'media',image::json,
                            'content',content,'state',state) FROM "Post" WHERE id IS NOT NULL"""))
    assert result['media']==[] and result['state']=='DRAFT'
    assert result['settings'].get('__type')=='threads'
    return result


def channels(a,b):
    app.sql("""INSERT INTO "Customer" (id,name,"orgId","updatedAt") VALUES ('news-group','News',:'org',now());
               INSERT INTO "Integration" (id,"internalId","organizationId",name,"providerIdentifier",type,token)
               VALUES ('newsroom','slack-fixture',:'org','Local','slack','social','');""",org=a[1])
    def load(cookie):
        return [row for row in api('/integrations/list',cookie=cookie)['integrations'] if row['id']=='newsroom']
    cookie=a[0]
    change('PUT','/integrations/newsroom/group',cookie,{'group':'news-group'})
    request('/integrations/newsroom/nickname',cookie=cookie,body={'name':'Editorial','picture':''},status=201)
    states=[]
    for action in ('disable','enable'):
        request('/integrations/'+action,cookie=cookie,body={'id':'newsroom'},status=201)
        item,=load(cookie)
        assert item['name']=='Editorial' and item['customer']['name']=='News'
        states.append(item['disabled'])
    assert states==[True,False] and not load(b[0])
    change('PUT','/integrations/newsroom/group',cookie,{'group':''})
    assert load(cookie)[0]['customer'] is None
    capture('SRC-e62f5266cd',group='News',nickname=item['name'],disabled=states,ungrouped=True,foreign=[])


def media(a,b):
    import base64
    from sdk_pair import PNG
    boundary='PostralCase'
    data=(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.png"\r\n'
          'Content-Type: image/png\r\n\r\n').encode()+base64.b64decode(PNG)+f'\r\n--{boundary}--\r\n'.encode()
    conn=HTTPConnection(HOST,3000,timeout=20)
    try:
        conn.request('POST','/media/upload-simple',data,{'Cookie':a[0],'Origin':WEB,
                     'Content-Type':'multipart/form-data; boundary='+boundary})
        response=conn.getresponse()
        assert response.status==201
        result=json.loads(response.read())
    finally:
        conn.close()
    key=result['id']
    path='/media/'+key+'/status'
    stored=api(path,cookie=a[0])
    assert stored['id']==key and stored['path']==result['path']
    assert stored['originalName']=='sample.png' and stored['name'].endswith('.png')
    foreign,_=request(path,cookie=b[0],status=404)
    removed=change('DELETE','/media/'+key,a[0])
    assert removed['id']==key and removed['deletedAt']
    missing,_=request(path,cookie=a[0],status=404)
    assert missing==foreign and b'Media not found' in missing
    assert app.sql("""SELECT count(*) FROM "Media" WHERE id=:'id' AND "deletedAt" IS NOT NULL
                      AND "organizationId"=:'org'""",id=key,org=a[1])=='1'
    capture('SRC-221b3d514a',statuses=[201,200,404,200,404],state=stored['status'],
            name=stored['originalName'],missing=json.loads(missing),tenantIsolated=True)


def browser():
    app.start('web', [app.BIN/'next','dev','--webpack','-H',HOST,'-p','4200'],
              lambda: request('/auth/login',port=4200)[0],cwd=app.ROOT/'apps/frontend',timeout=200,
              env=dict(os.environ,NODE_ENV='development'))
    app.run('browser',['node',HERE/'paired.cjs'],timeout=210,cwd=app.LAB,
            env=dict(os.environ,NODE_PATH=str(app.LAB/'node_modules')))
    result = json.loads((app.LAB/'visible.json').read_text())
    assert result == {'login':True,'register':True,'duplicate':400,'new':200,'activation':True}
    return result


def main():
    app.configure()
    os.environ.pop('POSTRAL_CLOUD_PREVIEW')
    os.environ['MASTODON_URL']='https://news.example.invalid'
    os.environ['MOBILE_APP_SCHEME']='fixture://return'
    for name in ('backend','orchestrator'):
        app.run('build-'+name,[app.BIN/'nest','build'],cwd=app.ROOT/'apps'/name,timeout=600)
    app.database(commercial=False)
    app.redis()
    app.temporal()
    with mailbox() as messages:
        service('backend')
        service('orchestrator')
        root, headers = request('/')
        assert root == b'App is running!'
        capture('SRC-0ffb565ae7', status=200, contentType=headers.get_content_type(), body=root.decode())
        worker_response = api('/monitor/queue/main')
        assert worker_response == {'status':'success','message':'Queue main is healthy.'}
        app.worker(messages)
        capture('SRC-a72dbe8917', response=worker_response, executedWorkflow='sendSingleEmailWorkflow',mailCount=1)
        _, headers = request('/auth/oauth-mobile-callback?code=sample%20%2B&state=state%261',status=302)
        assert headers['Location']=='fixture://return?code=sample+%2B&state=state%261'
        capture('configuredCallback',status=302,location=headers['Location'])
        a=owner('a',messages,cloud=False)
        b=owner('b',messages,cloud=False)
        data,_=request('/auth/register',body={'provider':'LOCAL','email':'cw02-a@example.invalid',
                         'password':secrets.token_urlsafe(24),'company':'Duplicate'},status=400)
        assert data==b'Email already exists'
        assert app.sql('SELECT count(*) FROM "Organization"')=='2'
        app.stage('set lifecycle',lambda:records(a,b))
        app.stage('signature lifecycle',lambda:signatures(a,b))
        app.stage('notification read state',lambda:notifications(a,b))
        def drafts():
            initial=[]
            def reload_all():
                initial.append(draft_values())
                restart()
            draft(a,b,app.sql,reload_all)
            restored=draft_values()
            assert initial==[restored]
            capture('PR-FUNC-1610',**restored)
            app.worker(messages,'-after')
            capture('PR-FUNC-1635',persisted=1,foreignCount=0,receipt=None,workerMail=1)
        app.stage('draft persistence',drafts)
        for cookie, org in (a,b):
            assert api('/user/self',cookie=cookie)['orgId']==org
            assert app.sql("""SELECT count(*) FROM "UserOrganization" WHERE "organizationId"=:'org'
                              AND NOT disabled AND role='SUPERADMIN';""",org=org)=='1'
        capture('PR-FUNC-1603',organizations=2,owners=[1,1],sameSessionAfterRestart=True)
        def visible():
            result=browser()
            assert app.sql('SELECT count(*) FROM "Organization"')=='3'
            capture('PR-FUNC-1601',browser=result,registration=200,activation=[True,False],
                    blockedLogin=400,duplicateError=data.decode(),session=True)
        app.stage('browser account',visible)
        app.stage('public API and SDK',lambda:sdk_pair(a,b,capture))
        app.stage('channel lifecycle',lambda:channels(a,b))
        app.stage('multipart library lifecycle',lambda:media(a,b))
        app.stage('post analytics windows',lambda:metrics(a,b,capture))
        assert api('/health/status',port=3002)=={'status':'ok'}
        app.stop('temporal')
        assert api('/health/status',port=3002,status=500)=={'status':'error'}
        capture('SRC-25ac2b8c44',available=[200,'ok'],disconnected=[500,'error'])
        (HERE/'result.json').write_text(json.dumps(dict(revision=(HERE/'revision').read_text().strip(),
                                                    observations=observations),sort_keys=True))
        assert not app.FAILED


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        print('FAILED',type(exc).__name__,[(Path(t.filename).name,t.lineno) for t in traceback.extract_tb(exc.__traceback__)])
        sys.exit(1)
    finally:
        for key in reversed(list(app.PROCESSES)):
            app.stop(key)
