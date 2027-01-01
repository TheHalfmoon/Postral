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
diagnostics = {}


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
              if name in ('backend','orchestrator') else None)


def change(method, path, cookie, body=None, *, status=200):
    conn = HTTPConnection(HOST, 3000, timeout=15)
    try:
        conn.request(method, path, json.dumps(body) if body else None, {
            'Cookie': cookie, 'Origin': WEB, 'Content-Type': 'application/json'})
        response = conn.getresponse()
        raw = response.read()
        assert response.status == status, response.status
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


def administration(a,b):
    # Exercise both roles against identical records. Fixed dates keep aggregate windows reproducible.
    app.sql("""UPDATE "User" SET "isSuperAdmin"=true WHERE email='cw02-a@example.invalid';
               INSERT INTO "Errors" (id,platform,message,"postId","organizationId","createdAt","updatedAt")
               SELECT e.id,e.platform,e.message,p.id,:'org',e.stamp::timestamp,now()
               FROM "Post" p CROSS JOIN (VALUES
               ('older','threads','An unknown error occurred','2025-04-01 12:00'),
               ('newer','mastodon','Known issue','2025-04-02 12:00')
               ) e(id,platform,message,stamp)
               WHERE p."organizationId"=:'org' AND p."deletedAt" IS NULL""",org=a[1])
    try:
        path='/announcements'
        notice={'title':'Maintenance','description':'Brief outage','color':'WARNING'}
        request(path,cookie=b[0],body=notice,status=400)
        assert api(path,cookie=b[0])==[]
        created=api(path,cookie=a[0],body=notice,status=201)
        assert all(created[k]==v for k,v in notice.items())
        assert api(path,cookie=b[0])==api(path,cookie=a[0])==[created]
        assert change('DELETE',path+'/'+created['id'],a[0])['id']==created['id']
        assert api(path,cookie=b[0])==api(path,cookie=a[0])==[]
        capture('SRC-cca7d48191',notice=notice,visible=[0,1,0],nonAdminWrite=400)
        path='/admin/errors'
        window='/admin/stats?from=2025-04-01&to=2025-04-02'
        for target in (path+'?limit=1&page=0',path+'/platforms',window):
            denied,_=request(target,cookie=b[0],status=400)
            assert b'Unauthorized' in denied
        def ids(query):
            result=api(path+'?'+query,cookie=a[0])
            return [i['id'] for i in result['items']]
        pages=[]
        for index in (0,1):
            result=api(path+'?limit=1&page='+str(index),cookie=a[0])
            item,=result['items']
            assert result['page']==index and result['total']==2 and result['hasMore']==(index==0)
            assert item['organization']['id']==a[1]
            pages.append(item['id'])
        assert pages==['newer','older'] and ids('page=2&limit=1')==[]
        totals=api(window,cookie=a[0])['errors']
        assert totals=={'total':2,'perSocial':[{'provider':p,'count':1} for p in ('mastodon','threads')]}
        capture('SRC-e8b5b4e309',pages=pages,emptyEnd=True,totals=totals,reader=[400,400,400])
        filtered={q:ids(q) for q in ('unknownFirst=true','platform=threads','email=CW02-A','email=cw02-b')}
        for query in filtered:
            denied,_=request(path+'?'+query,cookie=b[0],status=400)
            assert b'Unauthorized' in denied
        assert list(filtered.values())==[['older','newer'],['older'],pages,[]]
        daily=api(window.replace('to=2025-04-02','to=2025-04-01'),cookie=a[0])['errors']
        assert daily=={'total':1,'perSocial':[{'provider':'threads','count':1}]}
        assert api(path+'/platforms',cookie=a[0])==['mastodon','threads']
    finally:
        app.sql("""UPDATE "User" SET "isSuperAdmin"=false WHERE email='cw02-a@example.invalid'""")
    request(window,cookie=a[0],status=400)
    capture('PR-FUNC-1633',filters=filtered,oneDay=daily,readerDenied=True,deniedFilters=len(filtered),demoted=400)


def comments(a):
    from journey import MARKER
    key=app.sql("""SELECT id FROM "Post" WHERE "organizationId"=:'org' AND "deletedAt" IS NULL""",org=a[1])
    path='/public/posts/'+key
    post,=api(path)
    assert post['content']==MARKER and post['integration']['providerIdentifier']=='threads'
    path+='/comments'
    assert api(path)=={'comments':[]}
    request(path,body={'content':'Anonymous'},status=400)
    root=api(path,body={'content':'Ready?','displayName':'Visitor'},status=201)
    reply=api(path,body={'content':'Yes','displayName':'Editor','parentId':root['id']},status=201)
    def thread():
        rows={r['id']:r for r in api(path)['comments']}
        assert set(rows)=={root['id'],reply['id']}
        assert all(row['postId']==key for row in rows.values())
        assert rows[reply['id']]['parentId']==root['id'] and rows[root['id']]['parentId'] is None
        return rows[root['id']],rows[reply['id']]
    rows=thread()
    authors=[[r['name'],r['content']] for r in rows]
    assert authors==[['Visitor','Ready?'],['Editor','Yes']] and all(r['resolvedAt'] is None for r in rows)
    capture('SRC-dd774eac4b',preview=post['content'],missingAuthor=400,thread=authors)
    states=[]
    for value in (True,False,True):
        result=change('PUT','/posts/comments/'+root['id']+'/resolve',a[0],{'resolved':value})
        current,child=thread()
        assert result['resolvedAt']==current['resolvedAt'] and child==rows[1]
        assert current['name']==rows[0]['name'] and current['content']==rows[0]['content']
        states.append(bool(current['resolvedAt']))
    assert states==[True,False,True]
    capture('PR-FUNC-1625',authors=authors,linkedReply=True,resolution=states)


def local_client(a,b):
    # Enroll before the existing persistence restart. Enable claims only for the synthetic app.
    path='/user/oauth-app'
    payload={'name':'Local reader','redirectUrl':WEB+'/return'}
    client=api(path,cookie=a[0],body=payload,status=201)
    assert client['clientSecret'] and client['clientId']
    request(path,cookie=a[0],body=payload,status=400)
    edited=change('PUT',path,a[0],{'name':'Review client'})
    assert edited['id']==client['id'] and edited['name']=='Review client'
    assert api(path,cookie=b[0]) is False
    os.environ['OPENAI_OAUTH_CLIENT_ID']=client['clientId']
    return client


def consent(a,b,client):
    from urllib.parse import parse_qs,urlsplit,urlencode
    path='/user/oauth-app'
    authorized='/user/approved-apps'
    saved=api(path,cookie=a[0])
    assert saved['id']==client['id'] and saved['name']=='Review client' and 'clientSecret' not in saved
    params={'client_id':client['clientId'],'state':'review + answer'}
    screen=api('/oauth/authorize?'+urlencode(dict(params,response_type='code')))
    assert screen['app']['name']==saved['name'] and screen['state']==params['state']
    assert 'clientSecret' not in screen['app']
    def choose(action):
        body=dict(params,action=action,organization_id=b[1])
        url=api('/oauth/authorize',cookie=b[0],body=body,status=201)['redirect']
        assert url.split('?')[0]==client['redirectUrl']
        result=parse_qs(urlsplit(url).query)
        assert result['state']==[params['state']]
        return result
    denial=choose('deny')
    assert denial['error']==['access_denied'] and 'code' not in denial
    assert api(authorized,cookie=b[0])==[]
    code,=choose('approve')['code']
    token=api('/oauth/token',body={'grant_type':'authorization_code','code':code,
              'client_id':client['clientId'],'client_secret':client['clientSecret']})
    assert token['id']==b[1] and token['token_type']=='bearer'
    def profile(status):
        conn=HTTPConnection(HOST,3000,timeout=15)
        try:
            conn.request('GET','/oauth/userinfo',headers={'Authorization':'Bearer '+token['access_token']})
            response=conn.getresponse()
            assert response.status==status,response.status
            return json.loads(response.read())
        finally:
            conn.close()
    import developer_pair
    check_revocation=developer_pair.mcp(token['access_token'],b[1])
    active=profile(200)
    assert active['email']=='cw02-b@example.invalid' and active['email_verified'] is True
    assert active['sub']==app.sql("""SELECT id FROM "User" WHERE email='cw02-b@example.invalid'""")
    grant,=api(authorized,cookie=b[0])
    assert grant['oauthApp']['name']==saved['name'] and 'accessToken' not in grant
    assert api(authorized,cookie=a[0])==[]
    assert change('DELETE',authorized+'/'+grant['id'],b[0])=={'success':True}
    assert api(authorized,cookie=b[0])==[]
    capture('SRC-4632256eae',grantCounts=[0,1,0],name=grant['oauthApp']['name'],foreignCount=0)
    assert profile(401)['error']=='invalid_token'
    check_revocation(capture)
    capture('SRC-5b16120d95',deny=denial['error'],state=screen['state'],subjectMatched=True,
            verified=active['email_verified'],profileStatuses=[200,401])
    assert change('DELETE',path,a[0])=={'success':True}
    assert api(path,cookie=a[0]) is False
    capture('SRC-7f8335d868',name=client['name'],duplicate=400,afterRestart=saved['name'],
            redirect=saved['redirectUrl'],removed=True,foreign=False)


def cookies(headers):
    from http.cookies import SimpleCookie
    jar=SimpleCookie()
    for header in headers.get_all('Set-Cookie'):
        jar.load(header)
    return jar


def membership(a,b,messages):
    from urllib.parse import urlsplit,parse_qs
    from journey import MARKER,calendar
    path='/settings/team'
    email='cw02-b@example.invalid'
    def role():
        team=api(path,cookie=a[0])['users']
        return {item['user']['email']:item['role'] for item in team}.get(email)
    def orgs(cookie):
        return {row['id'] for row in api('/user/organizations',cookie=cookie)}
    assert role() is None and orgs(b[0])=={b[1]}
    invitation=api(path,cookie=a[0],body={'email':email,'role':'USER','sendEmail':False},status=201)
    assert invitation['url'].startswith(WEB+'/?org=')
    token,=parse_qs(urlsplit(invitation['url']).query)['org']
    assert api('/user/join-org',cookie=b[0],body={'org':token})=={'id':a[1]}
    assert role()=='USER' and orgs(b[0])=={a[1],b[1]}

    def select(cookie,org):
        _,headers=request('/user/change-org',cookie=cookie,body={'id':org})
        selected=cookies(headers)['showorg']
        assert selected.value==org and selected['secure'] and selected['httponly'] and selected['expires']
        active=b[0]+'; '+selected.OutputString(attrs=[])
        assert api('/user/self',cookie=active)['orgId']==org
        return active

    visitor=select(b[0],a[1])
    item,=calendar(visitor,'01')
    route='/posts/'+item['i']
    draft,=api(route,cookie=visitor)['posts']
    assert draft['content']==MARKER
    home=select(visitor,b[1])
    assert calendar(home,'01')==[]
    request(route,cookie=home,status=404)
    visitor=select(home,a[1])
    assert calendar(visitor,'01')==[item]
    reopened,=api(route,cookie=visitor)['posts']
    assert reopened['id']==draft['id'] and reopened['content']==draft['content']
    capture('PR-FUNC-1604',reloadedDraft=MARKER,calendarCounts=[1,0,1],selectionCookie=True,homeDraft=404)

    target=path+'/'+api('/user/self',cookie=visitor)['id']
    edit={'role':'ADMIN'}
    denial=change('PUT',target,visitor,edit,status=402)
    assert denial['statusCode']==402 and role()=='USER'
    preference='/settings/shortlink'
    assert api(preference,cookie=visitor)=={'shortlink':'ASK'}
    request(preference,cookie=visitor,body={'shortlink':'YES'},status=402)
    assert api(preference,cookie=a[0])=={'shortlink':'ASK'}
    assert change('PUT',target,a[0],edit)['role']=='ADMIN'
    assert role()=='ADMIN' and api('/user/self',cookie=visitor)['role']=='ADMIN'
    capture('PR-FUNC-1605',reader=402,owner=200,roles=['USER','ADMIN'],message=denial['message'])
    request(preference,cookie=visitor,body={'shortlink':'YES'},status=201)
    assert api(preference,cookie=a[0])=={'shortlink':'YES'}
    assert api(preference,cookie=home)=={'shortlink':'ASK'}
    capture('SRC-01ec385214',role=role(),preference=['ASK','YES'],other='ASK',writes=[402,201])
    app.stop('orchestrator')
    service('orchestrator')
    assert role()=='ADMIN' and api('/user/self',cookie=visitor)['role']=='ADMIN'
    assert api(preference,cookie=visitor)=={'shortlink':'YES'}
    assert orgs(home)=={a[1],b[1]} and calendar(visitor,'01')==[item]
    capture('teamRestart',membershipCount=2,role='ADMIN',shortlink='YES',drafts=1)
    app.stage('Temporal scheduling and member read state',lambda:schedules(a[0],visitor,home))
    app.stage('team editing and approvals',lambda:collaborate(a[0],visitor))
    calendar_snapshot=calendar(a[0],'01')
    assert calendar_snapshot and calendar(visitor,'01')==calendar_snapshot
    kept=api(route,cookie=a[0])['posts']
    assert kept and api(route,cookie=visitor)['posts']==kept
    change('DELETE',target,a[0])
    assert role() is None and orgs(home)=={b[1]}
    _,headers=request('/user/self',cookie=visitor,status=403)
    assert headers['reload']=='true'
    request(route,cookie=visitor,status=403)
    request('/posts?startDate=2030-02-01T00:00:00.000Z&endDate=2030-02-01T23:59:59.999Z',
            cookie=visitor,status=403)
    assert calendar(a[0],'01')==calendar_snapshot
    assert calendar(home,'01')==[]
    assert api(route,cookie=a[0])['posts']==kept
    assert api('/user/self',cookie=home)['orgId']==b[1]
    assert api(preference,cookie=home)=={'shortlink':'ASK'}
    assert api(preference,cookie=a[0])=={'shortlink':'YES'}
    print('PASS membership removal denies stale draft read and preserves both owners and preferences')
    capture('PR-FUNC-1606',joined=True,roles=['USER','ADMIN',None],organizationCounts=[1,2,1],
            invitation='link',staleSelection=403)
    return reset_profile(home,email,b[1],messages)


def reset_profile(cookie,email,org,messages):
    import re
    zone='Asia/Riyadh'
    request('/user/timezone',cookie=cookie,body={'timezoneName':zone},status=201)
    assert api('/user/self',cookie=cookie)['timezoneName']==zone
    import time
    def renewal(delay):
        before=len(messages)
        assert api('/auth/forgot',body={'email':email},status=201)=={'forgot':True}
        mail,=[m for m in messages[before:] if m['To']==email and m['Subject']=='Reset your password']
        html=mail.get_body(preferencelist=('html',)).get_content()
        link,=re.findall(re.escape(WEB)+r'/auth/forgot/([^"]+)"',html)
        password=secrets.token_urlsafe(24)
        reset={'token':link,'password':password,'repeatPassword':password}
        time.sleep(delay)
        results=[api('/auth/forgot-return',body=reset,status=201)['reset'] for _ in range(2)]
        return password,results
    # The preserved checkout compares issuance in whole seconds. Keep the immediate
    # observation separate and require single-use on the candidate in both cases.
    _,immediate=renewal(0)
    assert immediate[0] is True and isinstance(immediate[1],bool)
    diagnostics['immediateResetReplayDenied']=not immediate[1]
    password,results=renewal(1.1)
    assert results==[True,False]
    request('/user/self',cookie=cookie,status=401)
    def login():
        data,headers=request('/auth/login',body={'provider':'LOCAL','email':email,'password':password})
        assert json.loads(data)['login']
        session=cookies(headers)['auth'].OutputString(attrs=[])
        profile=api('/user/self',cookie=session)
        assert profile['timezoneName']==zone and profile['orgId']==org
        return session
    _,headers=request('/user/logout',cookie=login(),body={})
    assert headers['logout']=='true'
    cleared=cookies(headers)
    for field in ('auth','showorg'):
        assert cleared[field].value=='' and int(cleared[field]['max-age'])<=0
    request('/user/self',status=401)
    active=login()
    capture('SRC-5567af1f12',timezone=zone,returnedToOwnOrganization=True,
            logoutClears=['auth','showorg'],anonymous=401,relogin=True)
    capture('passwordReset',accepted=[True,False],oldSession=401,login=200,logout=200)
    return active


def public_api(a,path,body=None):
    key=app.sql("""SELECT "apiKey" FROM "Organization" WHERE id=:'org'""",org=a[1])
    assert key
    conn=HTTPConnection(HOST,3000,timeout=30)
    try:
        conn.request('POST' if body else 'GET','/public/v1'+path,json.dumps(body) if body else None,
                     {'Authorization':key,'Content-Type':'application/json'})
        response=conn.getresponse()
        assert response.status==(201 if body else 200),response.status
        return json.loads(response.read())
    finally:
        conn.close()


def history(a):
    # Cross the API's fixed 100-record page, including both states on each page.
    app.sql("""INSERT INTO "Post" (id,"organizationId","integrationId",content,"group","publishDate",
                         "updatedAt",state,"releaseId","releaseURL",error,image)
               SELECT 'history-'||i,:'org','paired-news','Item '||i,'history-group-'||i,
                      timestamp '2023-04-02' + i*interval '1 minute',now(),
                      (CASE WHEN i%2=0 THEN 'PUBLISHED' ELSE 'ERROR' END)::"State",
                      CASE WHEN i%2=0 THEN 'external-'||i END,
                      CASE WHEN i%2=0 THEN 'https://example.invalid/history/'||i END,
                      CASE WHEN i%2=1 THEN 'Channel disabled' END,'[]'
               FROM generate_series(0,101) i""",org=a[1])
    def read():
        path='/posts?startDate=2023-04-02T00:00:00Z&endDate=2023-04-03T00:00:00Z&page='
        pages=[public_api(a,path+str(i)) for i in range(3)]
        assert [len(p['posts']) for p in pages]==[100,2,0]
        assert [p['hasMore'] for p in pages]==[True,False,False]
        rows=[]
        for page,result in enumerate(pages):
            assert result['total']==102 and result['page']==page and result['limit']==100
            for row in result['posts']:
                i=len(rows)
                assert row['id']=='history-'+str(i)
                assert row['state']==('ERROR' if i%2 else 'PUBLISHED')
                assert row['releaseURL']==(None if i%2 else 'https://example.invalid/history/'+str(i))
                assert row['releaseId']==(None if i%2 else 'external-'+str(i))
                assert row['error']==("We couldn't post to Mastodon because your News channel is disabled." if i%2 else None)
                rows.append([row[field] for field in ('id','state','releaseURL','releaseId','error','publishDate')])
        return rows
    before=read()
    restart()
    after=read()
    assert before==after
    capture('PR-FUNC-1616',pages=[100,2,0],published=51,failed=51,afterRestart=True,
            boundary=after[99:101],ordering='ascending by minute')


def aggregates(a):
    from datetime import date,timedelta
    app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,
                "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
               VALUES ('report-channel','913',:'org','Report','threads','social',
                       'analytics-fixture',false,false,false,'[]')""",org=a[1])
    path='/analytics/report-channel?date='
    assert api(path+'1',cookie=a[0])==[]
    weekly,=api(path+'7',cookie=a[0])
    assert weekly['label']=='Views' and weekly['total']=='16' and weekly['aggregation']=='sum'
    assert [point['total'] for point in weekly['data']]==[5,11]
    first,last=[date.fromisoformat(point['date']) for point in weekly['data']]
    assert last-first==timedelta(days=1) and 'previous' not in weekly
    # Keep the upstream placeholder visible as a separately checked intentional difference.
    diagnostics['legacyPercentage']=weekly.get('percentageChange')
    capture('PR-FUNC-1621',points=[5,11],spacingDays=1,aggregation=weekly['aggregation'],
            views=weekly['total'],oneDay=[],previous=None)
    assert public_api(a,path+'7')==[weekly] and public_api(a,path+'1')==[]
    from developer_pair import cli
    token=app.sql('SELECT "apiKey" FROM "Organization" WHERE id=:\'org\'',org=a[1])
    assert cli(token,'analytics','report-channel','7')==[weekly]
    assert cli(token,'analytics','report-channel','1')==[]
    print('PASS installed CLI channel readings and empty window')
    uploaded=app.sql("""SELECT id FROM "Media" WHERE "organizationId"=:'org' AND "deletedAt" IS NULL
                        ORDER BY "createdAt" LIMIT 1""",org=a[1])
    status=public_api(a,'/media/'+uploaded+'/status')
    assert status['id']==uploaded and status['path'].endswith('.png') and status['status']=='ready'
    lifecycle=observations['PR-FUNC-1628']
    assert lifecycle['softDeleted'] and lifecycle['state']=='DRAFT'
    capture('SRC-ba5d8905cf',draft=lifecycle['state'],deleted=lifecycle['softDeleted'],
            media=status['status'],views=weekly['total'],empty=[])


def portfolios(a,b):
    from journey import MARKER
    app.sql("""INSERT INTO "Customer" (id,name,"orgId","updatedAt")
               VALUES ('features-group','Features',:'org',now())""",org=a[1])
    cookie=a[0]
    customers='/integrations/customers'
    for channel,group in (('cw02-disconnected','news-group'),('newsroom','features-group')):
        change('PUT','/integrations/'+channel+'/group',cookie,{'group':group})
    assert change('PUT',customers+'/news-group',cookie,{'name':'Daily'})['name']=='Daily'
    assert sorted(row['name'] for row in api(customers,cookie=cookie))==['Daily','Features']
    assert not api(customers,cookie=b[0])
    query='/posts?startDate=2030-02-01T00:00:00Z&endDate=2030-02-02T00:00:00Z&customer='
    seen=[]
    for key in ('news-group','features-group','news-group'):
        accounts=api('/integrations/list',cookie=cookie)['integrations']
        account,=[row for row in accounts if row['customer'] and row['customer']['id']==key]
        posts=api(query+key,cookie=cookie)['p']
        assert all(row['n']['i']==account['id'] and row['c']==MARKER for row in posts)
        seen.append([account['customer']['name'],account['id'],len(posts)])
    assert seen==[['Daily','cw02-disconnected',1],['Features','newsroom',0],['Daily','cw02-disconnected',1]]
    assert api(query+'news-group',cookie=b[0])['p']==[]
    capture('PR-FUNC-1607',portfolios=seen,foreignCount=0)


def multi_schedule(a,b):
    """Persist both sides of a two-channel edit and inspect the same timers after restart."""
    assert 'threads' in os.environ['EXCLUDE_QUEUE'].split(',')
    cookie=a[0]
    assert api('/user/self',cookie=b[0])['orgId']==b[1]!=a[1]
    start='2032-02-11T14:00:00.000Z'
    end='2032-02-11T17:00:00.000Z'
    channels=['cw02-disconnected','report-channel']
    payload=dict(type='schedule',shortLink=False,date=start,tags=[],posts=[
        dict(integration=dict(id=c),settings=dict(__type='threads'),
             value=[dict(content='Shared revision '+str(i),image=[])]) for i,c in enumerate(channels)])
    created=api('/posts',cookie=cookie,body=payload,status=201)
    ids={r['integration']:r['postId'] for r in created}
    assert set(ids)==set(channels) and len(set(ids.values()))==2
    def read(i):
        path='/posts/'+ids[channels[i]]
        request(path,cookie=b[0],status=404)
        row,=api(path,cookie=cookie)['posts']
        assert row['state']=='QUEUE' and not row['releaseId']
        return row
    initial=[read(i) for i in range(2)]
    runs=[await_workflow(row['id'],'waiting',deadline=start) for row in initial]
    assert all(row['publishDate']==start for row in initial)
    assert initial[0]['group']!=initial[1]['group']
    for i,row in enumerate(initial):
        item=payload['posts'][i]
        item['group']=row['group']
        item['value'][0].update(id=row['id'],content='Edited revision '+str(i))
    payload['date']=end
    again=api('/posts',cookie=cookie,body=payload,status=201)
    assert {r['integration']:r['postId'] for r in again}==ids
    timers=[await_workflow(row['id'],'waiting',runs[i],end) for i,row in enumerate(initial)]
    def snapshot():
        rows=[read(i) for i in range(2)]
        assert [row['content'] for row in rows]==['Edited revision 0','Edited revision 1']
        assert all(row['publishDate']==end for row in rows)
        page=public_api(a,'/posts?startDate=2032-02-11T00:00:00Z&endDate=2032-02-12T00:00:00Z')
        assert page['total']==2 and {r['id'] for r in page['posts']}==set(ids.values())
        assert all(r['state']=='QUEUE' and r['publishDate']==end and not r['releaseId'] for r in page['posts'])
        return rows
    before=snapshot()
    app.stop('orchestrator')
    service('orchestrator')
    assert snapshot()==before
    for i,row in enumerate(before):
        assert await_workflow(row['id'],'waiting',deadline=end)==timers[i]
        assert change('DELETE','/posts/'+row['group'],cookie)=={'id':row['id']}
        await_workflow(row['id'],'paused')
    capture('multiSchedule',channels=channels,original=start,edited=end,retained=2,replacedTimers=2,terminatedRuns=2,deadlineToleranceSeconds=5,
            foreign=404,afterWorkerRestart=True,cancelled=2)


def linked_drafts(a):
    from journey import calendar
    cookie=a[0]
    channel='cw02-disconnected'
    other='report-channel'
    image=json.loads(app.sql("""SELECT json_build_object('id',id,'path',path,'thumbnail',thumbnail)
               FROM "Media" WHERE "organizationId"=:'org' AND "deletedAt" IS NULL
               ORDER BY "createdAt" LIMIT 1""",org=a[1]))
    assert image.pop('thumbnail') is None
    image['alt']='Sample image'
    values=[{'content':'Review this','image':[image]}]
    body={'type':'draft','shortLink':False,'date':'2030-02-08T23:50:00.000Z','tags':[],
          'posts':[{'integration':{'id':ch},'settings':{'__type':'threads'},'value':values}
                   for ch in (channel,other)]}
    first,second=api('/posts',body=body,cookie=cookie,status=201)
    key=first['postId']
    assert {p['i'] for p in calendar(cookie,'08')}=={key,second['postId']}
    route='/posts/'+key
    group=api(route,cookie=cookie)['group']
    loaded=api('/posts/group/'+group,cookie=cookie)
    sibling,=loaded['siblings']
    assert sibling['integration']==other and sibling['posts'][0]['id']==second['postId']
    moved='2030-02-09T00:10:00.000Z'
    result=change('PUT',route+'/date',cookie,{'date':moved,'action':'update'})
    assert result['state']=='DRAFT' and result['publishDate']==moved
    assert [p['i'] for p in calendar(cookie,'08')]==[second['postId']]
    assert [p['i'] for p in calendar(cookie,'09')]==[key]
    note=api(route+'/comments',body={'content':'Recheck date'},cookie=cookie,status=201)
    assert note['postId']==key
    export='/posts/group/'+group+'/debug-export'
    request(export,cookie=cookie,status=403)
    app.sql("""UPDATE "User" SET "isSuperAdmin"=true WHERE email='cw02-a@example.invalid'""")
    try:
        payload=api(export,cookie=cookie)
    finally:
        app.sql("""UPDATE "User" SET "isSuperAdmin"=false WHERE email='cw02-a@example.invalid'""")
    exported,=payload['posts']
    assert payload['date']==moved and exported['group']==group
    assert exported['integration']['id']=='REPLACE_WITH_LOCAL_INTEGRATION_ID'
    assert exported['value'][0]['image']==[image]
    request('/posts',body=payload,cookie=cookie,status=400)
    assert len(calendar(cookie,'09'))==1
    # Reassign the channel and remove the source group to import a new copy.
    exported['integration']['id']=other
    del exported['group'],payload['_debug']
    clone,=api('/posts',cookie=cookie,body=payload,status=201)
    copy=api('/posts/'+clone['postId'],cookie=cookie)
    assert clone['postId']!=key and copy['group']!=group
    assert copy['posts'][0]['publishDate']==moved and copy['posts'][0]['image'][0]['id']==image['id']
    capture('PR-FUNC-1634',exportDate=moved,memberDenied=403,unresolved=400,remapped=True,
            newPost=True,newGroup=True,retainedImage=True)
    deleted=change('DELETE','/media/'+image['id'],cookie)
    assert deleted['deletedAt'] and deleted['thumbnail'] is None
    request('/media/'+image['id']+'/status',cookie=cookie,status=404)
    for entry in (first,second,clone):
        post,=api('/posts/'+entry['postId'],cookie=cookie)['posts']
        attached,=post['image']
        assert all(attached[k]==v for k,v in image.items()) and not attached.get('thumbnail')
    capture('PR-FUNC-1618',referencesAfterDeletion=3,alt=image['alt'],thumbnail=None,libraryStatus=404)
    assert change('DELETE','/posts/'+group,cookie)=={'id':key}
    request(route,cookie=cookie,status=404)
    assert [p['i'] for p in calendar(cookie,'09')]==[clone['postId']]
    assert [p['i'] for p in calendar(cookie,'08')]==[second['postId']]
    assert app.sql("""SELECT count(*) FROM "Post" p JOIN "Comments" c ON c."postId"=p.id
                      WHERE p.id=:'key' AND p."deletedAt" IS NOT NULL AND p.state='DRAFT'
                      AND p."releaseId" IS NULL AND c.content='Recheck date'""",key=key)=='1'
    capture('SRC-221421dfb0',channels=2,siblings=1,moved=moved,commentRetained=True,
            deletedStatus=404,otherUnaffected=True,receipt=None)


def submit(cookie,content,date,*,mode='draft',previous=None):
    item={'integration':{'id':'cw02-disconnected'},'settings':{'__type':'threads'},
          'value':[{'content':content,'image':[]}]}
    if previous:
        item['group']=previous['group']
        item['value'][0]['id']=previous['id']
    body={'type':mode,'shortLink':False,'date':date,'tags':[],'posts':[item]}
    created,=api('/posts',cookie=cookie,body=body,status=201)
    saved,=api('/posts/'+created['postId'],cookie=cookie)['posts']
    assert saved['content']==content and saved['publishDate']==date
    return saved


def await_workflow(key,phase,exclude_run="",deadline=''):
    # A scheduling response precedes workflow startup. Wait for a durable timer
    # before editing, and a confirmed termination before scheduling again.
    import subprocess
    script="""const {Client,Connection}=require('@temporalio/client');
    (async()=>{
      const connection=await Connection.connect({address:process.env.TEMPORAL_ADDRESS});
      try {
        const client=new Client({connection,namespace:process.env.TEMPORAL_NAMESPACE});
        const handle=client.workflow.getHandle('post_'+process.argv[1]);
        for(let i=0;i<80;i++){
          try {
            const info=await handle.describe();
            if(info.runId===process.argv[3]) { await new Promise(done=>setTimeout(done,150)); continue; }
            if(process.argv[2]==='paused' && info.status.name==='TERMINATED') return;
            if(process.argv[2]==='completed' && info.status.name==='COMPLETED'){
              const history=await handle.fetchHistory();
              const starts=history.events.filter(e=>e.activityTaskStartedEventAttributes);
              if(!starts.length || starts.some(e=>e.activityTaskStartedEventAttributes.attempt!==1))
                throw new Error('Unexpected activity retry');
              process.stdout.write(info.runId);
              return;
            }
            if(process.argv[2]==='waiting' && info.status.name==='RUNNING'){
              const history=await handle.fetchHistory();
              if(history.events.some(event=>event.timerStartedEventAttributes)){
                if(process.argv[4]){
                  const timers=history.events.filter(event=>event.timerStartedEventAttributes);
                  if(timers.length!==1) throw Error('Unexpected timer count');
                  const timer=timers[0];
                  const duration=timer.timerStartedEventAttributes.startToFireTimeout;
                  const ms=t=>Number(t.seconds)*1000+Number(t.nanos||0)/1e6;
                  const target=ms(timer.eventTime)+ms(duration);
                  if(!(Math.abs(target-Date.parse(process.argv[4]))<5000)) throw Error('Deadline mismatch');
                  if(process.argv[3]){
                    const prior=client.workflow.getHandle(info.workflowId,process.argv[3]);
                    if((await prior.describe()).status.name!=='TERMINATED') throw Error('Old timer live');
                  }
                }
                process.stdout.write(info.runId);
                return;
              }
            }
          } catch(error) { if(error.name!=='WorkflowNotFoundError') throw error; }
          await new Promise(done=>setTimeout(done,150));
        }
        throw new Error('Workflow did not reach the expected phase');
      } finally { await connection.close(); }
    })().catch(()=>process.exit(1));"""
    run=subprocess.check_output(['node','-e',script,key,phase,exclude_run,deadline],cwd=app.ROOT,
                                stderr=subprocess.DEVNULL,timeout=25,text=True).strip()
    assert phase=='paused' or len(run)==36
    return run


def collaborate(owner,member):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    date='2030-02-17T10:00:00.000Z'
    draft=submit(owner,'Version one',date)
    key=draft['id']
    route='/posts/'+key
    visible='/public'+route+'/comments'
    barrier=Barrier(2)
    def edit():
        barrier.wait(timeout=15)
        return submit(owner,'Version two',date,previous=draft)
    def comment():
        barrier.wait(timeout=15)
        return api(route+'/comments',cookie=member,body={'content':'Needs review'},status=201)
    with ThreadPoolExecutor(max_workers=2) as pool:
        editing,commenting=pool.submit(edit),pool.submit(comment)
        revision,review=editing.result(),commenting.result()
    assert revision['id']==key==review['postId'] and revision['updatedAt']!=draft['updatedAt']
    for actor in (owner,member):
        current,=api(route,cookie=actor)['posts']
        assert current['content']=='Version two' and current['id']==key
        note,=api(visible,cookie=actor)['comments']
        assert note['id']==review['id'] and note['content']=='Needs review' and not note['resolvedAt']
    capture('PR-FUNC-1626',members=2,visibleToBoth=True,comment=note['content'],
            revisionChanged=True,samePost=True,content=revision['content'])
    # Test upstream comment semantics only. No Cloud approval is inferred.
    resolution='/posts/comments/'+review['id']+'/resolve'
    assert change('PUT',resolution,owner,{'resolved':True})['resolvedAt']
    edited=submit(member,'Version three',date,previous=revision)
    note,=api(visible)['comments']
    assert note['resolvedAt'] and edited['state']=='DRAFT'
    outcomes=[]
    for resolved in (False,True):
        if resolved:
            edited=submit(owner,'Separate resolved draft',date)
            key=edited['id']
            review=api('/posts/'+key+'/comments',cookie=member,body={'content':'Review second'},status=201)
            resolution='/posts/comments/'+review['id']+'/resolve'
        change('PUT',resolution,owner,{'resolved':resolved})
        queued=submit(owner,edited['content'],date,mode='schedule',previous=edited)
        assert queued['state']=='QUEUE' and queued['id']==key and not queued['releaseId']
        await_workflow(key,'waiting')
        due='2023-01-01T00:00:00.000Z'
        change('PUT','/posts/'+key+'/date',owner,{'date':due,'action':'schedule'})
        disconnected_result(key,due)
        note,=api('/public/posts/'+key+'/comments')['comments']
        assert bool(note['resolvedAt'])==resolved
        outcomes.append([resolved,'ERROR','Refresh channel needed',1])
    capture('PR-FUNC-1624',resolutionRetainedAfterEdit=True,
            scheduleWithOpenReview=True,scheduleWithResolvedReview=True,terminalOutcomes=outcomes)


def disconnected_result(key,due):
    import time
    for _ in range(120):
        if app.sql("""SELECT count(*) FROM "Errors" WHERE "postId"=:'key'""",key=key)=='1':
            break
        time.sleep(0.5)
    assert app.sql("""SELECT count(*) FROM "Errors" e JOIN "Post" p ON p.id=e."postId"
                    WHERE p.id=:'key' AND p.state='ERROR' AND p."releaseId" IS NULL
                    AND p."releaseURL" IS NULL AND p."publishDate"=:'due'::timestamp
                    AND e."createdAt">=p."publishDate" AND e.message='Refresh channel needed'""",
                    key=key,due=due)=='1'


def schedules(owner,member,home):
    from datetime import datetime,timezone,timedelta
    from journey import calendar
    path='/notifications'
    def unread():
        return [api(path,cookie=user)['total'] for user in (owner,member,home)]
    for actor in (owner,member):
        api(path+'/list',cookie=actor)
    assert unread()==[0,0,0]
    first='2030-02-18T23:55:00.000Z'
    second='2030-02-20T12:05:00.000Z'
    primary=submit(owner,'Move me',first,mode='schedule')
    cancelled=submit(owner,'Cancel me',second,mode='schedule')
    initial_run=await_workflow(primary['id'],'waiting')
    await_workflow(cancelled['id'],'waiting')
    assert primary['state']==cancelled['state']=='QUEUE'
    bad={'type':'schedule','shortLink':False,'date':first,'tags':[],
         'posts':[{'integration':{'id':'missing'},'value':[{'content':'Invalid','image':[]}]}]}
    error=api('/posts',cookie=owner,body=bad,status=400)
    assert error['message']=='Integration with id missing not found'
    assert [p['i'] for p in calendar(owner,'18')]==[primary['id']]
    assert [p['i'] for p in calendar(owner,'20')]==[cancelled['id']]
    capture('PR-FUNC-1612',dates=[first,second],states=['QUEUE','QUEUE'],invalid=error['message'],writes=2)
    key=primary['id']
    route='/posts/'+key+'/date'
    moved='2030-02-19T00:05:00.000Z'
    saved=change('PUT',route,owner,{'date':moved,'action':'update'})
    assert saved['publishDate']==moved and saved['state']=='QUEUE'
    moved_run=await_workflow(key,'waiting',initial_run)
    assert not calendar(owner,'18') and [p['i'] for p in calendar(member,'19')]==[key]
    assert change('DELETE','/posts/'+cancelled['group'],owner)=={'id':cancelled['id']}
    assert not calendar(owner,'20')
    await_workflow(cancelled['id'],'paused')
    # An immediate due time drives the actual Temporal workflow. The selected
    # account is disconnected and all provider activity queues remain off.
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id='cw02-disconnected'
                   AND disabled AND "refreshNeeded" """)=='1'
    # Move the timer backward across a UTC day boundary to a real,
    # imminent due instant. Never replace that target with an earlier date.
    due=datetime.now(timezone.utc).replace(microsecond=0)+timedelta(seconds=12)
    next_day=(due+timedelta(days=1)).replace(hour=0,minute=5,second=0)
    stamp=lambda value:value.strftime('%Y-%m-%dT%H:%M:%S.000Z')
    old=change('PUT',route,owner,{'date':stamp(next_day),'action':'update'})
    assert old['publishDate']==stamp(next_day)
    previous_run=await_workflow(key,'waiting',moved_run)
    saved=change('PUT',route,owner,{'date':stamp(due),'action':'update'})
    assert saved['publishDate']==stamp(due) and saved['state']=='QUEUE'
    active=await_workflow(key,'waiting',previous_run)
    app.stop('orchestrator')
    assert datetime.now(timezone.utc)<due
    service('orchestrator')
    disconnected_result(key,stamp(due))
    assert await_workflow(key,'completed')==active
    capture('PR-FUNC-1611',before=first,after=moved,cancelled=1,workerErrors=1,
            dueDayDelta=-1,exactTargetPreserved=True,noEarlyExecution=True,
            disconnected=True,providerReceipts=0)
    capture('PR-FUNC-1615',workerRestartedDuringTimer=True,sameRun=True,
            activityRetries=0,workerErrors=1,providerReceipts=0)
    before=unread()
    assert before==[1,1,0]
    message="We couldn't post to threads for Disconnected because you need to reconnect it. Please enable it and try again."
    def read(user):
        items=api(path+'/list',cookie=user)['notifications']
        assert sum(row['content']==message for row in items)==1
    read(owner)
    middle=unread()
    assert middle==[0,1,0]
    read(member)
    assert unread()==[0,0,0]
    capture('PR-FUNC-1623',counts=[before,middle,unread()],content=message,job='Refresh channel needed')


def widgets(a):
    import base64
    import subprocess
    from sdk_pair import PNG

    def put(key,value):
        result=subprocess.check_output(['redis-cli','-h',HOST,'SET',key,value,'EX','300'],
                                       timeout=5,stderr=subprocess.DEVNULL)
        assert result.strip()==b'OK'
    # The widget receives a ticket, never an account cookie. Fixture data is
    # isolated to each runner's Redis instance and expires after the test.
    session=secrets.token_hex(16)
    ticket=secrets.token_hex(32)
    put('uploadSession:'+session,a[1])
    put('uploadTicket:'+ticket,json.dumps({'org':a[1],'sessionId':session}))
    path='/media-widget/status?ticket='
    request(path+'missing',status=401)
    assert api(path+ticket)==[]
    def send(valid,status):
        boundary='WidgetCase'
        body=(b'--WidgetCase\r\nContent-Disposition: form-data; name="file"; filename="widget.png"\r\n'
              b'Content-Type: image/png\r\n\r\n'+base64.b64decode(PNG)+b'\r\n' if valid else b'')
        conn=HTTPConnection(HOST,3000,timeout=15)
        try:
            conn.request('POST','/media-widget/upload?ticket='+ticket,body+b'--WidgetCase--\r\n',
                         {'Content-Type':'multipart/form-data; boundary='+boundary})
            response=conn.getresponse()
            assert response.status==status,response.status
            return json.loads(response.read())
        finally:
            conn.close()
    assert send(False,400)['message']=='No file provided' and api(path+ticket)==[]
    media=send(True,201)
    row,=api(path+ticket)
    assert row['id']==media['id'] and row['originalName']=='widget.png' and row['path']==media['path']
    assert row['status']=='ready'
    put('uploadSession:'+session,'closed')
    request(path+ticket,status=401)
    capture('SRC-81e1b460de',statuses=[401,400,201,401],counts=[0,0,1],file=row['originalName'],state=row['status'])

    app.sql("""INSERT INTO "Clipping" (id,"organizationId",url,integrations,"updatedAt")
               VALUES ('preview-clip',:'org','https://example.invalid/video.mp4','[]',now())""",org=a[1])
    ticket=secrets.token_hex(32)
    put('clippingTicket:'+ticket,json.dumps({'org':a[1],'id':'preview-clip'}))
    def read(seen):
        result,headers=request('/clipping-widget/status?ticket='+ticket+('&seen=1' if seen else ''))
        assert headers['Cache-Control']=='no-store'
        clip=json.loads(result)
        assert clip['id']=='preview-clip' and not clip['clips']
        return [clip['status'],clip['report']]
    states=[read(False),read(True)]
    app.sql("""UPDATE "Clipping" SET status='failed',error='Fixture failure' WHERE id='preview-clip'""")
    states.extend([read(False),read(True),read(True)])
    assert states==[['analysing',False],['analysing',False],['failed',False],['failed',True],['failed',False]]
    capture('SRC-f556aad7b9',states=states,cache='no-store')


def rules(a):
    cookie=a[0]
    path='/automations'
    payload={'platform':'facebook','name':'Review rule','trigger':{'match':'exact','keywords':['hours']},
             'reply':['Open at noon']}
    created=api(path,cookie=cookie,body=payload,status=201)
    key=created['id']
    original,=api(path,cookie=cookie)
    assert original['activated'] and original['stats']=={'sent':0,'failed':0,'skipped':0}
    app.sql("""INSERT INTO "AutomationRun" (id,"organizationId","automationId","integrationId",platform,
                   "accountId","releaseId","eventId","senderId",text,status,"updatedAt")
               SELECT 'run-'||i,:'org',:'key','synthetic','facebook','page','source','event-'||i,
                      'sender-'||i,'hours',s::"AutomationRunStatus",now()
               FROM (VALUES (1,'FAILED'),(2,'SKIPPED'),(3,'SKIPPED')) v(i,s)""",org=a[1],key=key)
    route=path+'/'+key
    assert change('PUT',route+'/activate',cookie,{'status':False})==created
    disabled,=api(path,cookie=cookie)
    payload['trigger']['keywords']=['opening']
    assert change('PUT',route,cookie,payload)==created
    edited,=api(path,cookie=cookie)
    assert not disabled['activated'] and not edited['activated']
    assert disabled['stats']==edited['stats']=={'sent':0,'failed':1,'skipped':2}
    assert edited['trigger']['keywords']==['opening']
    assert change('DELETE',route,cookie)==created and api(path,cookie=cookie)==[]
    capture('SRC-f9c28788bf',activated=[True,False,False],stats=edited['stats'],seededRuns=3,
            keywords=edited['trigger']['keywords'],remaining=0)


def enterprise(a):
    import subprocess
    def action(path,params):
        # The synthetic tenant provisioner uses the isolated runner issuer.
        script="""const jwt=require('jsonwebtoken');
            process.stdout.write(jwt.sign(JSON.parse(require('fs').readFileSync(0,'utf8')),
                                     process.env.JWT_SECRET,{expiresIn:60}));"""
        signed=subprocess.check_output(['node','-e',script],input=json.dumps(params),text=True,
                                       cwd=app.ROOT,stderr=subprocess.DEVNULL,timeout=10)
        return api('/enterprise/'+path,body={'params':signed},status=201)
    account=action('create-user',{'id':'isolated','name':'Test','saasName':'paired',
                                   'email':'trial@example.invalid'})
    org=account['id']
    assert org!=a[1] and account['apiKey']
    assert app.sql("""SELECT count(*) FROM "UserOrganization" m JOIN "User" u ON m."userId"=u.id
                      WHERE m."organizationId"=:'org' AND u.email='trial+paired@example.invalid'
                      AND m.role='SUPERADMIN' AND u.activated""",org=org)=='1'
    app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,"providerIdentifier",type,token)
               VALUES ('tenant-account','inactive',:'org','Test','threads','social','')""",org=org)
    tenant=(None,org)
    channel,=public_api(tenant,'/integrations')
    assert channel['id']=='tenant-account'
    params={'apiKey':account['apiKey'],'id':'tenant-account'}
    assert action('delete-channel',params)=={'success':True}
    assert public_api(tenant,'/integrations')==[]
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id='tenant-account'
                      AND "organizationId"=:'org' AND "deletedAt" IS NOT NULL""",org=org)=='1'
    assert any(item['id']=='cw02-disconnected' for item in public_api(a,'/integrations'))
    capture('SRC-8b367d888b',provisioned=True,owner='SUPERADMIN',channels=[1,0],originalUnchanged=True)


def connect_limit(a):
    import subprocess
    result=public_api(a,'/integrations/connect',{'integration':'threads'})
    assert result['url'].startswith(WEB+'/integrations/connect/')
    token=result['url'].split('/')[-1]
    path='/integrations/public/connect/'+token
    assert api(path)['identifier']=='threads'
    # Exercise the same link under the legacy free tier with zero available
    # channels. Only the plan flag changes, there is no payment transport.
    app.stop('backend')
    os.environ['STRIPE_PUBLISHABLE_KEY']='local-entitlement-fixture'
    service('backend')
    reason=api(path,body={},status=400)['message']
    reference=(HERE/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373'
    brand='Postiz' if reference else 'Postral'
    assert reason==f'This {brand} workspace reached the channel limit of its plan, it has to be upgraded before another channel can be added'
    diagnostics['limitBrand']=brand
    assert subprocess.check_output(['redis-cli','-h',HOST,'EXPIRE','connectLink:'+token,'0'],
                                  stderr=subprocess.DEVNULL,timeout=5).strip()==b'1'
    missing=api(path,body={},status=404)['message']
    assert missing=='This connection link expired, please ask for a new one'
    capture('SRC-e9bca5d376',provider='threads',statuses=[201,200,400,404],expired=missing,
            limit=reason.replace(brand,'{product}'))


def webhook(a):
    from urllib.parse import urlencode
    # RFC 5737 documentation address. The isolated origin records this exact
    # target and never delegates it to the network.
    path='/webhooks'
    base='https://192.0.2.42'
    channel='cw02-disconnected'
    form={'name':'Test sink','url':base+'/accepted','integrations':[{'id':channel}]}
    created=api(path,cookie=a[0],body=form,status=201)
    event={'event':'review','message':'Ready?','sequence':3}
    responses=[]
    for suffix in ('accepted','unavailable','interrupted'):
        if responses:
            form.update(id=created['id'],url=base+'/'+suffix,name='Revised sink')
            assert change('PUT',path,a[0],form)==created
        row,=api(path,cookie=a[0])
        assert row['name']==form['name'] and row['url']==form['url']
        assert row['integrations'][0]['integration']['id']==channel
        target=path+'/send?'+urlencode({'url':row['url']})
        responses.append(api(target,cookie=a[0],body=event,status=201)['send'])
    reference=(HERE/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373'
    assert responses==([True,True,True] if reference else [True,False,False])
    observed=[json.loads(line) for line in (app.LAB/'paired-hooks').read_text().splitlines()]
    redirects='default' if reference else 'error'
    assert observed==[[suffix,event,redirects] for suffix in ('accepted','unavailable','interrupted')]
    redirected=api(path+'/send?'+urlencode({'url':base+'/redirect'}),cookie=a[0],body=event,status=201)
    assert redirected['send'] is reference
    received=(app.LAB/'paired-307').read_text().splitlines()
    assert received==(['/first','/second'] if reference else ['/first'])
    diagnostics['redirect307']=received
    change('DELETE',path+'/'+created['id'],a[0])
    assert api(path,cookie=a[0])==[]
    capture('SRC-467fddd76c',channel=channel,updated=True,remaining=0,send=responses,redirect=redirects)
    capture('PR-FUNC-1627',outcomes=['202','503','interrupted'],payload=event,
            attempts=len(observed),acknowledged=responses)


def recurring(a):
    first='2030-03-01T11:00:00.000Z'
    channel='cw02-disconnected'
    row={'integration':{'id':channel},'settings':{'__type':'threads'},
         'value':[{'content':'Every two days','image':[]}]}
    query='/posts?startDate=2030-03-01T00:00:00Z&endDate=2030-03-06T23:59:59Z&page=0'
    expected=[first.replace('03-01',day) for day in ('03-01','03-03','03-05')]
    statuses=[]
    for mode in ('schedule','draft','schedule'):
        payload={'type':mode,'date':first,'shortLink':False,'tags':[],'posts':[row],'inter':2}
        created,=api('/posts',cookie=a[0],body=payload,status=201)
        key=created['postId']
        assert row['value'][0].get('id',key)==key
        row['value'][0]['id']=key
        listing=public_api(a,query)
        assert listing['total']==3 and [item['publishDate'] for item in listing['posts']]==expected
        state='DRAFT' if mode=='draft' else 'QUEUE'
        assert all(item['id']==key and item['state']==state and item['intervalInDays']==2 for item in listing['posts'])
        await_workflow(key,'paused' if mode=='draft' else 'waiting')
        row['group']=listing['posts'][0]['group']
        statuses.append(state)
    assert app.sql("""SELECT count(*) FROM "Post" WHERE "organizationId"=:'org' AND "intervalInDays"=2
                      AND "deletedAt" IS NULL""",org=a[1])=='1'
    assert change('DELETE','/posts/'+row['group'],a[0])=={'id':key}
    assert not public_api(a,query)['posts']
    capture('PR-FUNC-1613',dates=expected,states=statuses,storedRoots=1,duplicates=0,afterRemoval=0)


def content_boundaries(a,b):
    def count():
        return int(app.sql('SELECT count(*) FROM "Post"'))
    before=count()
    outcomes={}
    for channel,provider in [('cw02-disconnected','threads'),('paired-news','mastodon')]:
        def item(content,**settings):
            return {'integration':{'id':channel},'settings':{'__type':provider,**settings},
                    'value':[{'content':content,'image':[]}]}
        # Threads counts Unicode code points. Mastodon counts UTF-16 units.
        posts=[item('ت'*500),item('ت'*501),item(''),item('🌍'*251)]
        if provider=='threads':
            posts.append(item('AI label',made_with_ai='invalid'))
        result=api('/posts/valid',cookie=a[0],body={'posts':posts},status=201)
        assert len(result)==len(posts)
        assert all(row['identifier']==provider and row['id']==channel and row['maximumCharacters']==500
                   for row in result)
        observations=[[row['valid'],row['tooLong'],row['emptyContent']] for row in result]
        assert observations[:3]==[[True,False,False],[True,True,False],[True,False,True]]
        assert observations[3]==[True,provider=='mastodon',False]
        if provider=='threads':
            assert observations[4]==[False,False,False] and result[4]['settingsError']
        request('/posts/valid',cookie=b[0],body={'posts':[posts[0]]},status=400)
        messages=[]
        for post in [posts[1],posts[2],posts[-1]]:
            payload={'posts':[post],'type':'schedule','shortLink':False,'tags':[],'date':'2030-02-24T00:00:00.000Z'}
            rejection=api('/posts',cookie=a[0],body=payload,status=400)
            assert rejection['provider']==provider and rejection['message']
            messages.append(rejection['message'])
        outcomes[provider]={'checks':observations,'rejections':messages,'foreign':400}
    assert count()==before
    capture('controlledContent',providers=outcomes,writes=0)


def thread_preview(a):
    media=json.loads(app.sql("""SELECT json_build_object('id',id,'path',path)
                 FROM "Media" WHERE "organizationId"=:'org' AND "deletedAt" IS NULL
                 ORDER BY "createdAt" LIMIT 1""",org=a[1]))
    item={'integration':{'id':'cw02-disconnected'},'settings':{'__type':'threads'},'value':[
        {'content':'<p dir="ltr">First version</p>','image':[media]},
        {'content':'<p dir="auto"><span dir="sideways">Before edit</span> <a href="invalid-relative">Text</a></p>','image':[]}]}
    payload={'date':'2030-02-24T08:30:00.000Z','tags':[],'shortLink':False,'type':'draft','posts':[item]}
    ticket,=api('/posts',cookie=a[0],body=payload,status=201)
    key=ticket['postId']
    before=api('/posts/'+key,cookie=a[0])
    assert len(before['posts'])==2
    first,second=[row['content'] for row in before['posts']]
    assert 'sideways' not in second and 'href=' not in second and 'Before edit' in second
    diagnostics['storedDirections']=['dir="ltr"' in first,'dir="auto"' in second]
    item['group']=before['group']
    for row,original in zip(item['value'],before['posts'],strict=True):
        row['id']=original['id']
    item['value'][0]['content']='<p>Updated thread <a href="https://example.invalid/story">Read story</a></p>'
    item['value'][1]['content']='<p dir="rtl">تحديث جديد</p>'
    saved,=api('/posts',cookie=a[0],body=payload,status=201)
    assert saved['postId']==key
    head,reply=api('/public/posts/'+key)
    assert head['id']==key and reply['id']==before['posts'][1]['id']
    assert json.loads(head['image'])[0]['id']==media['id'] and reply['parentPostId']==key
    assert head['content']==item['value'][0]['content']
    reference=(HERE/'revision').read_text().strip()=='b951c4a4d88371733c160b680253590bb045d373'
    assert reply['content']==('<p>تحديث جديد</p>' if reference else item['value'][1]['content'])
    try:
        app.run('visible-thread',['node',HERE/'paired.cjs'],timeout=210,cwd=app.LAB,
                env=dict(os.environ,NODE_PATH=str(app.LAB/'node_modules'),PAIRED_PREVIEW=key,
                         PAIRED_IMAGE=media['path']))
    finally:
        import re
        log=(app.LAB/'visible-thread.log').read_text(errors='ignore')
        if 'PREVIEW decode' not in log:
            app.diagnostics('web')
        for diagnostic in re.findall(r'^PREVIEW [a-z]+[ 0-9]*$',log,re.M):
            print(diagnostic)
    result=json.loads((app.LAB/'thread.json').read_text())
    if reference:
        assert result=={'statuses':[500,500]}
    else:
        assert result=={'statuses':[200],'en':'Updated thread Read story','ar':'تحديث جديد',
                        'link':'https://example.invalid/story','image':[1,1],'direction':'rtl','css':'rtl'}
    capture('PR-FUNC-1609',root=head['content'],reply=reply['content'],linkedReply=True,sameRoot=True,
            linkedMedia=True,browser=result)


def late_start(a):
    # Deliver a delayed workflow-start command only after the replacement
    # DRAFT has committed. All provider queues stay disabled on this runner.
    draft=submit(a[0],'Keep this draft','2030-04-01T00:00:00.000Z')
    key=draft['id']
    app.run('late-start',[app.TEMPORAL,'workflow','execute','--workflow-id','late-test-'+key,
            '--type','postWorkflowV113','--task-queue','main','--input',
            json.dumps({'taskQueue':'threads','postId':key,'organizationId':a[1]})],timeout=60)
    current,=api('/posts/'+key,cookie=a[0])['posts']
    assert not current['releaseId'] and not current['releaseURL'] and current['content']==draft['content']
    diagnostics['lateStart']={'state':current['state'],'error':current['error'],
                              'unchanged':current['updatedAt']==draft['updatedAt']}


def connection(a,b):
    from urllib.parse import urlsplit,parse_qs
    callback='/integrations/social-connect/threads'
    def begin():
        raw,headers=request('/integrations/social/threads',cookie=a[0])
        target=urlsplit(json.loads(raw)['url'])
        assert target.hostname=='www.threads.net' and target.path=='/oauth/authorize'
        query=parse_qs(target.query)
        assert query['client_id']==['pair-app']
        assert set(query['scope'][0].split(','))=={'threads_basic','threads_content_publish',
                                                   'threads_manage_replies','threads_manage_insights'}
        return cookies(headers)['connect'].OutputString(attrs=[]),query['state'][0]
    def visible(cookie):
        rows=api('/integrations/list',cookie=cookie)['integrations']
        return [r for r in rows if r['internalId']=='paired-grant']
    assert not visible(a[0])
    browser,state=begin()
    cancelled={'code':'','timezone':'0','state':state}
    assert api(callback,cookie=browser,body=cancelled,status=409)['msg']=='Authentication failed'
    assert not visible(a[0])
    browser,state=begin()
    consent={'code':'fixture-consent','timezone':'0','state':state}
    pending=api(callback,body=consent,status=428)
    assert pending['confirm']['platform']=='Threads' and not visible(a[0])
    accepted=api(callback,cookie=browser,body=consent,status=201)
    assert not {'token','refreshToken','customInstanceDetails'} & accepted.keys()
    assert accepted['internalId']=='paired-grant'
    request(callback,cookie=browser,body=consent,status=400)
    item,=visible(a[0])
    assert item['id']==accepted['id'] and not item['disabled'] and not item['refreshNeeded']
    assert not visible(b[0])
    from delivery_pair import delivery
    app.stage('isolated scheduled delivery',lambda:delivery(a,b,item['id'],service,await_workflow,capture,diagnostics))
    change('DELETE','/integrations',a[0],{'id':item['id']})
    assert not visible(a[0])
    assert app.sql("""SELECT count(*) FROM "Integration" WHERE id=:'key' AND "organizationId"=:'org'
                      AND "deletedAt" IS NOT NULL""",key=item['id'],org=a[1])=='1'
    calls=(app.LAB/'paired-grant').read_text().splitlines()
    assert calls==['code','exchange','profile']
    capture('controlledConnection',provider='threads',callbacks=[409,428,201,400],calls=calls,
            visible=[0,0,1,0],foreign=0,transport='offline')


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
    os.environ['THREADS_APP_ID']='pair-app'
    os.environ['THREADS_APP_SECRET']=secrets.token_hex(20)
    os.environ['AUTOMATIONS_VERIFY_TOKEN']=secrets.token_urlsafe(24)
    os.environ['MASTODON_URL']='https://news.example.invalid'
    os.environ['MOBILE_APP_SCHEME']='fixture://return'
    for name in ('backend','orchestrator'):
        app.run('build-'+name,[app.BIN/'nest','build'],cwd=app.ROOT/'apps'/name,timeout=600)
    app.database(commercial=False)
    app.redis()
    app.temporal()
    from developer_pair import commands
    app.stage('commands',lambda:commands(capture,diagnostics))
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
        capture('SRC-3f601d3fb9',provider='LOCAL',activation=[True,False],signIn=[400,200],
                authCookie=['Secure','HttpOnly'],duplicate=400,callback=observations['configuredCallback'])
        app.stage('set lifecycle',lambda:records(a,b))
        app.stage('signature lifecycle',lambda:signatures(a,b))
        app.stage('notification read state',lambda:notifications(a,b))
        client=app.stage('register local OAuth app',lambda:local_client(a,b))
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
        app.stage('consent and revocation',lambda:consent(a,b,client))
        app.stage('preview comments',lambda:comments(a))
        app.stage('platform administration',lambda:administration(a,b))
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
        app.stage('platform content validation',lambda:content_boundaries(a,b))
        app.stage('portfolio scope',lambda:portfolios(a,b))
        import boundaries
        app.stage('unconfigured AI',lambda:boundaries.ai_unconfigured(a,diagnostics))
        app.stage('external media reference',lambda:boundaries.import_asset(a,b,capture))
        app.stage('local clipping refusal and stale job',lambda:boundaries.clipping(a,b,capture))
        app.stage('fixed feed timer',lambda:boundaries.feed(a,b,change,capture))
        app.stage('controlled channel consent',lambda:connection(a,b))
        import ai_pair
        app.stage('controlled writing',lambda:ai_pair.writing(a,b,service,capture))
        import calendar_pair,clip_pair
        app.stage('calendar drag across zones',lambda:calendar_pair.drag(a,b,change,capture))
        app.stage('controlled clipping',lambda:clip_pair.clip(a,b,service,capture))
        renewed=app.stage('membership and password recovery',lambda:membership(a,b,messages))
        app.stage('dated channel totals and public v1',lambda:aggregates(a))
        app.stage('edited two-channel schedule',lambda:multi_schedule(a,(renewed,b[1])))
        app.stage('rendered bilingual thread',lambda:thread_preview(a))
        app.stage('draft export and media reuse',lambda:linked_drafts(a))
        app.stage('widget sessions',lambda:widgets(a))
        app.stage('automation lifecycle',lambda:rules(a))
        app.stage('test webhook outcomes',lambda:webhook(a))
        app.stage('recurrence and pause',lambda:recurring(a))
        app.stage('isolated enterprise provisioning',lambda:enterprise(a))
        app.stage('late workflow start after saving draft',lambda:late_start(a))
        app.stage('paginated publishing history',lambda:history(a))
        app.stage('connection link expiry and limit',lambda:connect_limit(a))
        from billing_pair import billing_pair
        app.stage('billing boundaries',lambda:billing_pair(a,messages,diagnostics,service))
        assert api('/health/status',port=3002)=={'status':'ok'}
        app.stop('temporal')
        assert api('/health/status',port=3002,status=500)=={'status':'error'}
        capture('SRC-25ac2b8c44',available=[200,'ok'],disconnected=[500,'error'])
        (HERE/'result.json').write_text(json.dumps(dict(revision=(HERE/'revision').read_text().strip(),
                                                    observations=observations,diagnostics=diagnostics),sort_keys=True))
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
