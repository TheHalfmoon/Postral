"""One real Cloud revision observed under one OAuth grant by four transports."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import socket
import subprocess
from urllib.parse import parse_qs, urlencode, urlsplit
import uuid

from developer_pair import cli, open_mcp
from journey import HOST, api, request
from paired import change, local_client


def exercise_grant(owner, publisher, sql, restart, restore):
    assert __debug__ and os.getpid()==1 and os.geteuid()!=0
    assert socket.if_nameindex()==[(1,'lo')] and 'threads' in os.environ['EXCLUDE_QUEUE'].split(',')
    cookie,org=owner
    app=local_client(publisher,owner)
    restart()
    def consent(action):
        result=api('/oauth/authorize',cookie=cookie,status=201,body=dict(action=action,
                   organization_id=org,client_id=app['clientId'],state='cloud-review'))
        assert result['redirect'].split('?')[0]==app['redirectUrl']
        query=parse_qs(urlsplit(result['redirect']).query)
        assert query['state']==['cloud-review']
        return query
    assert consent('deny')['error']==['access_denied']
    assert api('/user/approved-apps',cookie=cookie)==[]
    code,=consent('approve')['code']
    token=api('/oauth/token',body=dict(grant_type='authorization_code',code=code,
              client_id=app['clientId'],client_secret=app['clientSecret']))['access_token']
    grant,=api('/user/approved-apps',cookie=cookie)
    assert api('/user/approved-apps',cookie=publisher[0])==[]
    print('SHARED consent approved after denial')
    sid,bid=sql("""SELECT space,id FROM postral.brand WHERE org=:'org'""",org=org).split('|')
    channel='cg22-threads'
    sql("""INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",
        type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
        VALUES (:'channel','cg22',:'org','Local','threads','social','',false,false,false,'[]');
        """,channel=channel,org=org)
    assert sql("""SELECT count(*) FROM postral.owner_channel WHERE org=:'org' AND channel=:'channel'
        AND space=:'space' AND brand=:'brand' AND available""",channel=channel,org=org,space=sid,brand=bid)=='1'
    date='2032-03-15T12:00:00.000Z'
    body='Review one revision · للمراجعة'
    scope=dict(expectedOrg=org,spaceId=sid,brandId=bid,channelId=channel)
    create=dict(scope,content=body,publishDate=date,requestId=str(uuid.uuid4()))
    def draft():
        return api('/commercial/drafts',action='draft',cookie=cookie,body=create,status=201)['id']
    key=draft()
    assert draft()==key
    def current():
        row,=api('/commercial/reviews',cookie=cookie)['items']
        assert row['id']==key and row['content']==body and row['publishDate']==date
        return row
    first=current()
    assert first['decision'] is None
    revision=dict(scope,postId=key,revision=first['revision'])
    schedule=dict(revision,publishDate=date)
    window=dict(startDate='2032-03-15T00:00:00Z',endDate='2032-03-16T00:00:00Z')
    args=dict(name='postsListTool',arguments=window)
    rpc,_,names=open_mcp(token)
    assert 'postsListTool' in names
    def clients(state,seq):
        denied=state is None
        status=401 if denied else 200
        conn=HTTPConnection(HOST,3000,timeout=15)
        try:
            conn.request('GET','/public/v1/posts?'+urlencode(window),headers={'Authorization':token})
            response=conn.getresponse()
            assert response.status==status
            direct=json.loads(response.read())
        finally:
            conn.close()
        raw=subprocess.check_output(['node',Path(__file__).with_name('sdk_pair.cjs'),'--shared'],
            input=json.dumps([token,window,status]),text=True,timeout=35)
        command=cli(token,'posts',*window.values(),expected=3 if denied else 0)
        result=rpc('tools/call',args,seq,status)
        if denied:
            assert 'posts' not in direct and not raw and command is None and result is None
            print('SHARED 401 API SDK CLI MCP')
            return
        assert not result.get('isError')
        tools=(result.get('structuredContent') or json.loads(result['content'][0]['text']))['output']
        for label,page in [('API',direct),('SDK',json.loads(raw)),('CLI',command),('MCP',tools)]:
            assert page['total']==1 and not page['hasMore']
            row,=page['posts']
            assert (row['id'],row['content'],row['state'])==(key,body,state)
            assert row['publishDate']==(date[:19] if label=='MCP' else date)
            assert (row['integrationId'] if label=='MCP' else row['integration']['id'])==channel
            print('SHARED',seq,label,state)
    clients('DRAFT',3)
    request('/commercial/schedule',action='schedule',cookie=cookie,body=schedule,status=409)
    request('/commercial/reviews',action='review',cookie=publisher[0],body=dict(revision,approve=True),status=409)
    decision=api('/commercial/reviews',action='review',cookie=cookie,body=dict(revision,approve=True),status=201)
    assert decision['decision'] is True
    restart()
    restored=current()
    assert restored['revision']==first['revision'] and restored['decision'] is True
    rpc,_,_=open_mcp(token)
    clients('DRAFT',4)
    result=api('/commercial/schedule',action='schedule',cookie=cookie,body=schedule,status=201)
    assert result['id']==key and result['state']=='QUEUE' and result['dispatch']=='held'
    assert result['revision']==first['revision'] and result['channelId']==channel
    request('/commercial/schedule',action='schedule',cookie=cookie,body=schedule,status=409)
    clients('QUEUE',5)
    assert change('DELETE','/user/approved-apps/'+grant['id'],cookie)=={'success':True}
    clients(None,6)
    cli(token,'draft',channel,'threads',date,stdin='Denied',expected=3)
    assert api('/user/approved-apps',cookie=cookie)==[]
    assert sql("""SELECT count(*) FROM postral.dispatch d JOIN "Post" p ON p.id=d.post
        JOIN postral.review r USING (post,revision)
        WHERE r.decision AND r.org=d.org AND r.channel=d.channel AND d.org=:'org' AND d.post=:'post' AND d.status='held' AND p.state='QUEUE'
        AND p."releaseId" IS NULL AND p."releaseURL" IS NULL AND p.content=:'body'""",
        org=org,post=key,body=body)=='1'
    assert change('DELETE','/user/oauth-app',publisher[0])=={'success':True}
    print('SHARED one approved hold, no publication')
    def calendars():
        result=[]
        for session,tenant in [owner,publisher]:
            assert api('/user/self',cookie=session)['orgId']==tenant
            page=api('/commercial/calendar',cookie=session)
            assert page['orgId']==tenant
            result.append(page['items'])
        rows,foreign=result
        held,=rows
        assert held['id']==key and held['revision']==first['revision'] and not foreign
        assert held['dispatch']=='held' and held['content']==body
        return result
    before=calendars()
    restore()
    assert calendars()==before
    request('/commercial/schedule',action='schedule',cookie=publisher[0],body=schedule,status=409)
    request('/commercial/schedule',action='schedule',cookie=cookie,
            body=dict(schedule,revision='2001-01-01T00:00:00.000Z'),status=409)
    clients(None,7)
    assert calendars()==before and api('/user/approved-apps',cookie=cookie)==[]
    print('PASS clean database restore, separate calendars, rejected mutations and four revoked clients')
