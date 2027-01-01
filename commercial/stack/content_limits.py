"""Exercise every enabled adapter's service-side validation and reject invalid scheduling."""
import json
import re
from http.client import HTTPConnection

import check as app
from journey import HOST,WEB,api,request


LIMITS={
    'bluesky':300,'devto':100000,'discord':1980,'dribbble':40000,'facebook':63206,
    'wrapcast':800,'gmb':1500,'hashnode':10000,'instagram':2200,'instagram-standalone':2200,
    'kick':500,'lemmy':10000,'linkedin-page':3000,'linkedin':3000,'listmonk':100000000,
    'mastodon':500,'medium':100000,'mewe':63206,'moltbook':300,'nostr':100000,
    'pinterest':500,'reddit':10000,'skool':5000,'slack':400000,'telegram':4096,
    'threads':500,'tiktok-business':2200,'tiktok':2000,'tumblr':32768,'twitch':500,
    'vk':2048,'whop':50000,'wordpress':100000,'x':280,'youtube':5000,
}
TITLE='Local check'
TIKTOK=dict(privacy_level='SELF_ONLY',duet=False,stitch=False,comment=False,autoAddMusic='no',
            brand_content_toggle=False,brand_organic_toggle=False,content_posting_method='UPLOAD')
SETTINGS={
    'linkedin':{},'devto':dict(title=TITLE,tags=[]),'discord':dict(channel='7001'),
    'dribbble':dict(title=TITLE),'wrapcast':dict(subreddit=[dict(value=dict(id='local'))]),
    'hashnode':dict(title=TITLE,publication='7002',tags=[dict(label='Local',value='local')]),
    'instagram':dict(post_type='post'),'instagram-standalone':dict(post_type='post'),
    'lemmy':dict(subreddit=[dict(value=dict(subreddit='local',title=TITLE,id='7003'))]),
    'listmonk':dict(subject=TITLE,preview=TITLE,list='7004'),
    'medium':dict(title=TITLE,subtitle=TITLE),'mewe':dict(postType='timeline'),
    'pinterest':dict(board='7005'),
    'reddit':dict(subreddit=[dict(value=dict(subreddit='local',title=TITLE,type='self',is_flair_required=False))]),
    'skool':dict(title=TITLE,group='7006',label=TITLE),'slack':dict(channel='7007'),
    'tiktok':TIKTOK,'tiktok-business':TIKTOK,'whop':dict(company='7008',experience='7009'),
    'wordpress':dict(title=TITLE,type='post'),'x':dict(who_can_reply_post='everyone'),
    'youtube':dict(type='private',title=TITLE),
}


def inventory():
    # Count registered constructors only. mastodon-custom is retained but not registered.
    root=app.ROOT/'libraries/nestjs-libraries/src/integrations'
    classes=re.findall(r'^\s*new (\w+Provider)\(\),', (root/'integration.manager.ts').read_text(),re.M)
    providers={}
    for file in (root/'social').glob('*.provider.ts'):
        text=file.read_text()
        cls=re.search(r'export class (\w+Provider)\b',text)
        identifier=re.search(r"^\s*(?:override )?identifier = '([^']+)'",text,re.M)
        if cls and identifier:
            providers[cls[1]]=identifier[1]
    assert len(classes)==len(LIMITS) and {providers[c] for c in classes}==set(LIMITS)


def oversized(cookie,item,n):
    # The 100M Listmonk ceiling exceeds the 50 MiB JSON transport. Send the
    # complete real document in bounded chunks, with no large buffer or file.
    conn=HTTPConnection(HOST,3000,timeout=45)
    try:
        prefix,suffix=json.dumps({'posts':[item]}).encode().split(b'CONTENT_SLOT')
        conn.request('POST','/posts/valid',body=stream(prefix,suffix,n),headers={
            'Content-Length':str(len(prefix)+len(suffix)+n),'Content-Type':'application/json',
            'Cookie':cookie,'Origin':WEB})
        result=conn.getresponse()
        assert result.status==413,result.status
        result.read()
        return result.status
    finally:
        conn.close()


def stream(prefix,suffix,n):
    yield prefix
    chunk=b'x'*(256*1024)
    while n>0:
        yield chunk[:n]
        n-=len(chunk)
    yield suffix


def limits(a,b,image,video,capture,diagnostics):
    inventory()
    results={}
    baseline=app.sql("""SELECT count(*) FROM "Post" WHERE "organizationId"=:'org' """,org=a[1])
    def check_one(provider,size):
        channel='limits-'+provider
        app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,
                     "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
                   VALUES (:'channel',:'channel',:'org',:'channel',:'provider','social',
                           '',true,false,false,'[]')""",channel=channel,org=a[1],provider=provider)
        media=[]
        if provider in ('instagram','instagram-standalone','pinterest'):
            media=[image]
        elif provider in ('youtube','tiktok','tiktok-business'):
            media=[video]
        def item(content):
            return dict(integration=dict(id=channel),settings=dict(__type=provider,**SETTINGS.get(provider,{})),
                        value=[dict(content=content,image=media)])
        def validate(posts):
            rows=api('/posts/valid',cookie=a[0],body={'posts':posts},status=201)
            assert len(rows)==len(posts)
            for row in rows:
                assert row['identifier']==provider and row['id']==channel and row['maximumCharacters']==size
            return rows
        request('/posts/valid',cookie=b[0],body={'posts':[item('Local')]},status=400)
        if provider=='listmonk':
            example,=validate([item('Local')])
            assert example['valid'] and not example['tooLong']
            results[provider]=dict(maximum=size,ingress=[oversized(a[0],item('CONTENT_SLOT'),n)
                                                         for n in (size,size+1)])
        else:
            at=item('a'*size)
            over=item('a'*(size+1))
            left,right=validate([at,over])
            print('LIMIT',provider,left['valid'],left['errors'] is True,left['tooLong'],right['tooLong'])
            assert not left['tooLong'] and right['tooLong']
            kick=provider=='kick'
            if kick:
                from pathlib import Path
                revision=Path(__file__).with_name('revision').read_text().strip()
                candidate=revision!='b951c4a4d88371733c160b680253590bb045d373'
                extra=dict(at,settings={'__type':'kick','unexpected':True})
                wrong=dict(at,settings={'__type':'threads'})
                invalid,mismatch=validate([extra,wrong])
                assert not invalid['valid'] and not mismatch['valid']
                assert left['valid']==right['valid']==candidate
            else:
                assert left['valid'] and right['valid']
            assert left['errors']==right['errors']
            # Dribbble also needs an exact-size image. Preserve the order of
            # validation errors and exercise that independent prerequisite.
            expected='Requires one item' if provider=='dribbble' else True
            assert left['errors']==expected
            payload=dict(posts=[over],type='schedule',shortLink=False,tags=[],date='2030-06-01T00:00:00.000Z')
            rejection=api('/posts',cookie=a[0],body=payload,status=400)
            assert rejection['provider']==provider
            if kick:
                refusal='post is too long, please fix it' if candidate else right['settingsError']
                assert refusal and rejection['message']==refusal
                diagnostics['kickSettings']=dict(valid=left['valid'],extraDenied=not invalid['valid'],
                                                 wrongDiscriminatorDenied=not mismatch['valid'],overLimitDenied=True)
                results[provider]=dict(maximum=size,tooLong=[False,True],status=400)
            else:
                assert rejection['message']==('post is too long, please fix it' if expected is True else expected)
                results[provider]=dict(maximum=size,tooLong=[False,True],rejection=rejection['message'])
        app.sql("""UPDATE "Integration" SET "deletedAt"=now() WHERE id=:'channel'
                   AND "organizationId"=:'org' """,channel=channel,org=a[1])
    for provider,size in LIMITS.items():
        app.stage('length limit '+provider,lambda:check_one(provider,size))
    assert set(results)==set(LIMITS)
    after=app.sql("""SELECT count(*) FROM "Post" WHERE "organizationId"=:'org' """,org=a[1])
    assert baseline==after
    capture('controlledLimits',registered=len(results),channels=results,foreign=400,writes=0)
