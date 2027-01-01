"""Check scheduled posts against the actual retained adapters with no external network."""
from datetime import datetime, timedelta, timezone
import time

import check as app
from journey import api, request


# Internal account, expected provider receipt and exact returned link. Never use real grants.
CHANNELS = {
    'linkedin': ('501','urn:li:share:6001','https://www.linkedin.com/feed/update/urn:li:share:6001'),
    'linkedin-page': ('502','urn:li:share:6002','https://www.linkedin.com/feed/update/urn:li:share:6002'),
    'facebook': ('503','503_6003','https://www.facebook.com/503/posts/6003'),
    'mastodon': ('504','903','https://news.example.invalid/statuses/903'),
    'gmb': ('accounts/505/locations/705','accounts/505/locations/705/localPosts/6005',
            'https://example.invalid/local/6005'),
}


def publish(a,b,await_workflow,capture,image):
    # Start all five timers first. LinkedIn uses a durable wait between arming
    # and confirming the creation. Check they share no grants or receipts.
    pending={}
    results={}
    calls=app.LAB/'paired-channels'
    assert not calls.exists()
    for provider,(internal,receipt,link) in CHANNELS.items():
        channel='recording-'+provider
        print('CHANNEL schedule',provider)
        app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,
                    "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
                   VALUES (:'channel',:'internal',:'org',:'channel',:'provider','social',
                           :'channel',false,false,false,'[]')""",
                org=a[1],channel=channel,internal=internal,provider=provider)
        due=(datetime.now(timezone.utc)+timedelta(seconds=12)).strftime('%Y-%m-%dT%H:%M:%S.000Z')
        text='Recording '+internal.split('/')[-1]+' اختبار'
        media=[image] if provider=='gmb' else []
        post={'integration':{'id':channel},'settings':{'__type':provider},'value':[{'content':text,'image':media}]}
        ticket,=api('/posts',cookie=a[0],body={'date':due,'type':'schedule','tags':[],'shortLink':False,
                                                'posts':[post]},status=201)
        key=ticket['postId']
        path='/posts/'+key
        queued,=api(path,cookie=a[0])['posts']
        assert queued['state']=='QUEUE' and not queued['releaseId'] and queued['publishDate']==due
        run=await_workflow(key,'waiting')
        assert not calls.exists() or provider not in calls.read_text().splitlines()
        request(path,cookie=b[0],status=404)
        pending[provider]=(key,run,text,due,channel,media)
    deadline=time.monotonic()+90
    for provider,(key,run,text,due,channel,media) in pending.items():
        _,receipt,link=CHANNELS[provider]
        while time.monotonic()<deadline:
            if app.sql("""SELECT state FROM "Post" WHERE id=:'id'""",id=key)!='QUEUE':
                break
            time.sleep(.5)
        saved,=api('/posts/'+key,cookie=a[0])['posts']
        print('CHANNEL result',provider,saved['state'],calls.read_text().splitlines() if calls.exists() else [])
        assert saved['state']=='PUBLISHED' and saved['content']==text
        assert saved['releaseId']==receipt and saved['releaseURL']==link
        assert [item['id'] for item in saved['image']]==[item['id'] for item in media]
        assert app.sql("""SELECT count(*) FROM "Post" WHERE "releaseId"=:'receipt'
                        AND "integrationId"=:'channel' AND "publishDate"=:'due'::timestamp
                        AND "organizationId"=:'org' AND "updatedAt">="publishDate" """,
                       receipt=receipt,channel=channel,due=due,org=a[1])=='1'
        assert await_workflow(key,'completed')==run
        results[provider]=dict(receipt=receipt,url=link,media='png' if media else 'text')
        if provider=='mastodon':
            report='/analytics/'+channel+'/posts?date=7'
            assert api(report,cookie=b[0])==[]
            row,=api(report,cookie=a[0])
            assert row['id']==key and row['releaseURL']==link and row['content']==text
            metrics={m['label']:int(m['total']) for m in row['analytics']}
            assert metrics==dict(Favorites=0,Boosts=2,Replies=3)
            assert api(report,cookie=a[0])==[row]
            assert (app.LAB/'paired-channel-insights').read_text().splitlines()==['903']
            results[provider]['metrics']=metrics
        # Keep history intact, withdraw the seeded channel from later scenarios.
        app.sql("""UPDATE "Integration" SET "deletedAt"=now() WHERE id=:'channel'
                   AND "organizationId"=:'org' """,channel=channel,org=a[1])
    assert sorted(calls.read_text().splitlines())==sorted(CHANNELS)
    capture('controlledChannels',transport='offline',grants='synthetic',results=results,
            workerRetries=0,foreign=404,requestsPerChannel=1)
