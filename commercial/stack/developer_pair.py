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
    process=subprocess.run([binary,*args],input=stdin,text=True,capture_output=True,
                           timeout=35,env={'PATH':os.environ['PATH'],'POSTRAL_ACCESS_TOKEN':token,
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


def mcp(token):
    authorized_clients(token,200)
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
    assert 'integrationList' in names
    args=dict(name='integrationList',arguments={})
    result=rpc('tools/call',args,3)
    assert not result.get('isError')
    body=result.get('structuredContent') or json.loads(result['content'][0]['text'])
    assert body['output']==[]
    def revoked(capture):
        rpc('tools/call',args,4,401)
        authorized_clients(token,401)
        capture('PR-FUNC-1631',protocol=init['protocolVersion'],tools=names,
                scopedChannels=body['output'],revoked=401)
    return revoked
