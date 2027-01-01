"""Exercise the acquired CopilotKit transport over loopback only. Never log cookies or prompts."""
from contextlib import contextmanager
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import socket
from threading import Event, Thread
import time
import uuid

from journey import HOST, WEB, api, request
import check as app

ANSWER = ['Paired writing ', 'اختبار']
USAGE = dict(input_tokens=20, output_tokens=4, total_tokens=24,
             input_tokens_details={'cached_tokens':0}, output_tokens_details={'reasoning_tokens':0})


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        server = self.server
        size = int(self.headers.get('Content-Length', '0'))
        if self.path!='/v1/responses' or not 0<size<1024*1024 or self.headers.get('Authorization')!='Bearer local-pair':
            print('WRITING unexpected model request',self.path=='/v1/responses',size)
            self.send_error(400)
            return
        body = json.loads(self.rfile.read(size))
        model = body.get('model')
        stream = body.get('stream',False)
        if not isinstance(model,str) or not body.get('input'):
            self.send_error(400)
            return
        mode = server.mode if stream else 'title'
        print('WRITING model request',mode)
        server.calls.append(mode)
        msg = dict(type='message',id='msg_pair',role='assistant',status='completed',
                   content=[dict(type='output_text',text=''.join(ANSWER),annotations=[])])
        base = dict(id='resp_pair',object='response',created_at=int(time.time()),model=model)
        complete = dict(base, status='completed',output=[msg],usage=USAGE)
        if not stream:
            data = json.dumps(complete).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if mode=='failed':
            data=b'{"error":{"type":"invalid_request_error","message":"Test refusal"}}'
            self.send_response(400)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/event-stream')
        self.send_header('Cache-Control','no-cache')
        self.end_headers()
        def emit(name,**fields):
            event='response.'+name
            data=json.dumps(dict(type=event,**fields))
            self.wfile.write(f'event: {event}\ndata: {data}\n\n'.encode())
            self.wfile.flush()
        try:
            emit('created',response=dict(base,status='in_progress',output=[]))
            emit('output_item.added',output_index=0,item=dict(msg,status='in_progress',content=[]))
            for i,piece in enumerate(ANSWER):
                emit('output_text.delta',output_index=0,content_index=0,item_id=msg['id'],delta=piece)
                if i==0 and mode=='stall':
                    server.partial.set()
                    server.release.wait(8)
                    return
                time.sleep(.06)
            emit('output_item.done',output_index=0,item=msg)
            emit('completed',response=complete)
            self.wfile.write(b'data: [DONE]\n\n')
        except (BrokenPipeError,ConnectionResetError):
            if mode!='stall':
                raise


@contextmanager
def backend(service):
    assert __debug__ and HOST=='127.0.0.1' and os.getpid()==1 and os.geteuid()!=0
    assert socket.if_nameindex()==[(1,'lo')] and not os.environ.get('OPENAI_API_KEY')
    with ThreadingHTTPServer((HOST,0),Model) as server:
        server.mode='success'
        server.partial=Event()
        server.release=Event()
        server.calls=[]
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        app.stop('backend')
        try:
            env=dict(os.environ,OPENAI_API_KEY='local-pair',
                     OPENAI_BASE_URL='http://127.0.0.1:'+str(server.server_port)+'/v1',
                     COPILOTKIT_TELEMETRY_DISABLED='true',MASTRA_TELEMETRY_DISABLED='true')
            app.start('backend',['node','--experimental-require-module','dist/apps/backend/src/main.js'],
                      lambda: api('/auth/can-register')['register'] is True,
                      cwd=app.ROOT/'apps/backend',env=env)
            yield server
        finally:
            server.release.set()
            if 'backend' in app.PROCESSES:
                app.stop('backend')
            server.shutdown()
            thread.join()
            service('backend')


def answer(cookie,model,mode,agent='default',thread=None):
    model.mode=mode
    if mode=='stall':
        model.partial.clear()
        model.release.clear()
    client=HTTPConnection(HOST,3000,timeout=20)
    body=dict(threadId=thread or str(uuid.uuid4()),runId=str(uuid.uuid4()),tools=[],state={},
              context=[],forwardedProps={},messages=[dict(role='user',id=str(uuid.uuid4()),content='Rewrite this local fixture' if mode=='success' else 'Rephrase this local fixture')])
    packet=dict(method='agent/run',params={'agentId':agent},body=body)
    endpoint='/copilot/'+('chat' if agent=='default' else 'agent')
    events=[]
    chunks=[]
    usage=[]
    try:
        client.request('POST',endpoint,json.dumps(packet),{'Cookie':cookie,'Origin':WEB,
                       'Content-Type':'application/json','Accept':'text/event-stream'})
        response=client.getresponse()
        print('WRITING response',agent,mode,response.status,response.getheader('content-type','')[:35])
        assert response.status==200 and 'text/event-stream' in response.getheader('content-type','')
        for line in response:
            if not line.startswith(b'data:') or line[5:].strip()==b'[DONE]':
                continue
            event=json.loads(line[5:])
            kind=event.get('type')
            if kind in ('RUN_STARTED','RUN_ERROR','RUN_FINISHED','TEXT_MESSAGE_CONTENT','TEXT_MESSAGE_START','TEXT_MESSAGE_END'):
                events.append(kind)
            if kind=='RUN_FINISHED' and agent=='default':
                for entry in event.get('usage',[]):
                    usage.append([entry.get(k) for k in ('inputTokens','outputTokens','totalTokens')])
            if kind=='TEXT_MESSAGE_CONTENT':
                chunks.append(event['delta'])
                if mode=='stall':
                    client.sock.settimeout(1)
                    try:
                        while response.readline():
                            pass
                    except TimeoutError:
                        return ''.join(chunks)
                    raise AssertionError('Expected a stalled stream')
    finally:
        client.close()
        print('WRITING events',events[:12],sum(map(len,chunks)))
    if mode=='success':
        if agent=='default':
            print('WRITING token accounting',usage)
            assert usage==[[20,4,24]]
        assert 'RUN_FINISHED' in events and 'RUN_ERROR' not in events
        assert ''.join(chunks)==''.join(ANSWER)
    elif mode=='failed':
        assert not chunks and 'RUN_ERROR' in events
    return ''.join(chunks)


def writing(a,b,service,capture):
    with backend(service) as model:
        def credits():
            counters=[api('/copilot/credits?type='+k,cookie=a[0]) for k in ('ai_images','ai_videos','clipping_minutes')]
            ledger=app.sql("""SELECT count(*),coalesce(sum(credits),0) FROM "Credits"
                            WHERE "organizationId"=:'org' """,org=a[1])
            return counters,ledger
        initial=credits()
        part={'content':'Original local text','image':[]}
        item={'integration':{'id':'cw02-disconnected'},'settings':{'__type':'threads'},'value':[part]}
        payload={'date':'2032-06-09T09:00:00.000Z','tags':[],'shortLink':False,'type':'draft','posts':[item]}
        ticket,=api('/posts',cookie=a[0],body=payload,status=201)
        key=ticket['postId']
        route='/posts/'+key
        before=api(route,cookie=a[0])
        request(route,cookie=b[0],status=404)
        result=answer(a[0],model,'success')
        assert model.calls==['success'] and credits()==initial
        assert api(route,cookie=a[0])['posts']==before['posts']
        item['group']=before['group']
        part.update(id=key,content=result)
        saved,=api('/posts',cookie=a[0],body=payload,status=201)
        assert saved['postId']==key
        post,=api(route,cookie=a[0])['posts']
        assert post['content']==result and post['state']=='DRAFT' and not post['releaseId']
        try:
            partial=answer(a[0],model,'stall')
            assert partial==ANSWER[0] and model.partial.is_set()
        finally:
            model.release.set()
        assert model.calls==['success','stall']
        assert credits()==initial and api(route,cookie=a[0])['posts']==[post]
        answer(a[0],model,'failed')
        assert model.calls==['success','stall','failed']
        assert credits()==initial and api(route,cookie=a[0])['posts']==[post]
        outcome=agent_history(a,b,model)
        assert credits()==initial
    app.stop('orchestrator')
    service('orchestrator')
    assert api(route,cookie=a[0])['posts']==[post] and credits()==initial
    capture('PR-FUNC-1622',completed=result,draft='DRAFT',timeoutAfterFirstDelta=True,
            unchangedAfterCancel=True,mediaCreditsUnchanged=True,foreign=404,failureWithoutAppliedText=True,
            unchangedAfterRestart=True,restarted=["backend","orchestrator"],usage=USAGE)
    assert history(a[0],outcome[0])==outcome[1]
    capture('SRC-7ba2cfab1a',answer=''.join(ANSWER),mediaCreditsUnchanged=True,
            ledgerUnchanged=True,foreign=[],afterInterruption=outcome[1],retainedAfterRestart=True)


def history(cookie,thread):
    rows=api('/copilot/'+thread+'/list',cookie=cookie)['messages']
    results=[]
    for row in rows:
        body=row['content']
        text=body.get('content') or ''.join(part['text'] for part in body.get('parts',[]) if part['type']=='text')
        assert text in ('Rewrite this local fixture','Rephrase this local fixture',ANSWER[0],''.join(ANSWER))
        results.append([row['role'],text])
    return results


def agent_history(a,b,model):
    thread=str(uuid.uuid4())
    assert answer(a[0],model,'success','postiz',thread)==''.join(ANSWER)
    expected=[['user','Rewrite this local fixture'],['assistant',''.join(ANSWER)]]
    for _ in range(25):
        saved=history(a[0],thread)
        if saved==expected:
            break
        time.sleep(.2)
    print('WRITING first history',len(saved))
    assert saved==expected
    assert thread in {item['id'] for item in api('/copilot/list',cookie=a[0])['threads']}
    assert thread not in {item['id'] for item in api('/copilot/list',cookie=b[0])['threads']}
    assert not history(b[0],thread)
    try:
        partial=answer(a[0],model,'stall','postiz',thread)
        assert partial==ANSWER[0] and model.partial.is_set()
    finally:
        model.release.set()
    time.sleep(2)
    after=history(a[0],thread)
    print('WRITING interrupted history',len(after))
    assert after[:2]==expected and after[2:] in ([],[['user','Rephrase this local fixture']],
            [['user','Rephrase this local fixture'],['assistant',ANSWER[0]]])
    assert not history(b[0],thread)
    return thread,after
