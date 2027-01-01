"""Check scheduled posts against the actual retained adapters with no external network."""
from datetime import datetime, timedelta, timezone
import base64
import json
import time
import subprocess

import check as app
from journey import api, request


# Internal account, expected provider receipt and exact returned link. Never use real grants.
CHANNELS = {
    'linkedin': ('501','urn:li:share:6001','https://www.linkedin.com/feed/update/urn:li:share:6001'),
    'linkedin-page': ('502','urn:li:share:6002','https://www.linkedin.com/feed/update/urn:li:share:6002'),
    'instagram': ('506','6006','https://www.instagram.com/p/6006/'),
    'instagram-standalone': ('507','6007','https://www.instagram.com/p/6007/'),
    'pinterest': ('508','6008','https://www.pinterest.com/pin/6008'),
    'listmonk': ('509','campaign-6009','https://letters.example.invalid/api/campaigns/6009/preview'),
    'reddit': ('510','rc610','https://www.reddit.com/r/local/comments/rc610/'),
    'slack': ('511','1700000000.000611','https://local.slack.com/archives/C811/p1700000000000611'),
    'devto': ('512','6012','https://dev.to/local/test-6012'),
    'medium': ('518','6018','https://medium.com/@fixture/local-news-6018'),
    'wordpress': ('519','6019','https://blog.example.invalid/local-news/'),
    'hashnode': ('520','6020','https://fixture.hashnode.dev/local-news'),
    'whop': ('521','post_local','https://whop.com/experiences/exp_local/post_local'),
    'tumblr': ('fixtureblog','9007199254741022','https://www.tumblr.com/fixtureblog/9007199254741022'),
    'lemmy': ('523','6023','https://community.example.invalid/post/6023'),
    'vk': ('524','6024','https://vk.com/feed?w=wall524_6024'),
    'twitch': ('525','chat-6025','https://twitch.tv/fixture'),
    'skool': ('526','6026','https://www.skool.com/group-local/local-news'),
    'telegram': ('fixturechat','6027','https://t.me/fixturechat/6027'),
    'discord': ('528','6028','https://discord.com/channels/528/8028/6028'),
    'moltbook': ('529','6029','https://www.moltbook.com/post/6029'),
    'wrapcast': ('530','0x'+'ab'*20,'https://warpcast.com/localnews/0x'+'ab'*20),
    'dribbble': ('531','6031','https://dribbble.com/shots/6031'),
    'x': ('513','6013','https://twitter.com/fixture/status/6013'),
    'bluesky': ('did:plc:abcdefghijklmnopqrstuvwx',
                'at://did:plc:abcdefghijklmnopqrstuvwx/app.bsky.feed.post/3kftjoqu4hl2u',
                'https://bsky.app/profile/did:plc:abcdefghijklmnopqrstuvwx/post/3kftjoqu4hl2u'),
    'youtube': ('515','example6015','https://www.youtube.com/watch?v=example6015'),
    'tiktok': ('516','9007199254741017','https://www.tiktok.com/@fixture/video/9007199254741017'),
    'tiktok-business': ('517','9007199254741019','https://www.tiktok.com/@fixture/video/9007199254741019'),
    'facebook': ('503','503_6003','https://www.facebook.com/503/posts/6003'),
    'mastodon': ('504','903','https://news.example.invalid/statuses/903'),
    'gmb': ('accounts/505/locations/705','accounts/505/locations/705/localPosts/6005',
            'https://example.invalid/local/6005'),
}


def publish(a,b,await_workflow,capture,image,video,shot):
    # Start all timers first. LinkedIn uses a durable wait between arming
    # and confirming the creation. Check they share no grants or receipts.
    # Use the built application's own instance settings format and transient
    # secret. Neither a secret nor the sealed settings leave this namespace.
    script="""const {AuthService}=require('./dist/libraries/helpers/src/auth/auth.service.js');
      const fixtures={
        lemmy:{service:'https://community.example.invalid',identifier:'local-author',password:'offline'},
        skool:{client_id:'fixture-only',auth_token:'offline-only'},
        listmonk:{url:'https://letters.example.invalid',username:'fixture',password:'offline'},
        bluesky:{service:'https://social.example.invalid',identifier:'local.example.invalid',password:'offline'}
      };
      process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(fixtures)
          .map(([name,value])=>[name,AuthService.fixedEncryption(JSON.stringify(value))]))));"""
    sealed=subprocess.check_output(['node','--experimental-require-module','-e',script],
                                    cwd=app.ROOT/'apps/backend',text=True,timeout=10)
    sealed=json.loads(sealed)
    assert set(sealed)=={'listmonk','bluesky','lemmy','skool'}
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
        media=[dict(image,alt='One pixel صورة')] if provider in (
            'gmb','instagram','instagram-standalone','pinterest') else []
        settings={'__type':provider}
        if provider in ('youtube','tiktok','tiktok-business'):
            media=[video]
            if provider=='youtube':
                settings.update(title='Local news',type='private')
            else:
                from content_limits import TIKTOK
                settings.update(TIKTOK)
                settings['content_posting_method']='DIRECT_POST'
                app.sql("""UPDATE "Integration" SET profile='fixture' WHERE id=:'channel'
                           AND "organizationId"=:'org' """,channel=channel,org=a[1])
        if provider.startswith('instagram'):
            settings['post_type']='post'
        if provider=='reddit':
            settings.update(subreddit=[dict(value=dict(subreddit='local',title='Local news',
                                                        type='self',is_flair_required=False))])
        if provider=='devto':
            settings.update(title='Local news',tags=[])
        if provider=='medium':
            settings.update(title='Local news',subtitle='Local article',
                            tags=[dict(label='Local',value='local')])
        if provider=='wordpress':
            settings.update(title='Local news',type='posts',status='publish',categories=[7],tags=[9])
            site=dict(domain='https://blog.example.invalid',username='author',password='offline')
            encoded=base64.b64encode(json.dumps(site).encode()).decode()
            app.sql("""UPDATE "Integration" SET token=:'encoded'
                       WHERE id=:'channel' AND "organizationId"=:'org' """,
                    encoded=encoded,channel=channel,org=a[1])
        if provider=='hashnode':
            settings.update(title='Local news',publication='8020',
                            tags=[dict(label='JavaScript',value='56744721958ef13879b94cad')])
        if provider=='whop':
            settings.update(company='biz_local',experience='exp_local',title='Local news')
        if provider=='tumblr':
            settings.update(title='Local news',tags='local,news')
        if provider=='lemmy':
            settings.update(subreddit=[dict(value=dict(subreddit='local',title='Local news',id='8023'))])
        if provider=='twitch':
            app.sql("""UPDATE "Integration" SET profile='fixture' WHERE id=:'channel'
                       AND "organizationId"=:'org' """,channel=channel,org=a[1])
        if provider=='skool':
            settings.update(group='group-local',title='Local news',label='local')
        if provider=='wrapcast':
            settings.update(subreddit=[dict(value=dict(id='local'))])
        if provider=='dribbble':
            settings.update(title='Local artwork')
            media=[shot]
        if provider=='telegram':
            app.sql("""UPDATE "Integration" SET token='-1005027' WHERE id=:'channel'
                       AND "organizationId"=:'org' """,channel=channel,org=a[1])
        if provider=='discord':
            settings.update(channel='8028')
        if provider=='moltbook':
            settings.update(submolt='localnews')
        if provider=='slack':
            settings.update(channel='C811')
        if provider=='pinterest':
            settings['board']='8008'
        if provider=='x':
            settings.update(who_can_reply_post='everyone')
            app.sql("""UPDATE "Integration" SET token='oauth2:recording-x',profile='fixture'
                       WHERE id=:'channel' AND "organizationId"=:'org' """,channel=channel,org=a[1])
        if provider=='bluesky':
            text='Recording 514 اختبار'
        if provider in sealed:
            app.sql("""UPDATE "Integration" SET "customInstanceDetails"=:'sealed'
                       WHERE id=:'channel' AND "organizationId"=:'org' """,
                    sealed=sealed[provider],channel=channel,org=a[1])
        if provider=='listmonk':
            settings.update(subject='Local news',preview='Local',list='8009')
            text='<p>'+text+'</p><img src="'+image['path']+'" alt="One pixel صورة">'
        post={'integration':{'id':channel},'settings':settings,'value':[{'content':text,'image':media}]}
        if provider=='gmb':
            invalid=dict(post,value=[{'content':text,'image':media+media}])
            before=app.sql("""SELECT count(*) FROM "Post" WHERE "integrationId"=:'channel' """,channel=channel)
            issue,=api('/posts/valid',cookie=a[0],body={'posts':[invalid]},status=201)
            assert issue['errors']=='Google My Business posts can only have one image'
            refusal=api('/posts',cookie=a[0],body={'date':due,'type':'schedule','tags':[],'shortLink':False,
                                                  'posts':[invalid]},status=400)
            assert refusal['provider']==provider and refusal['message']==issue['errors']
            assert app.sql("""SELECT count(*) FROM "Post" WHERE "integrationId"=:'channel' """,channel=channel)==before=='0'
        ticket,=api('/posts',cookie=a[0],body={'date':due,'type':'schedule','tags':[],'shortLink':False,
                                                'posts':[post]},status=201)
        key=ticket['postId']
        path='/posts/'+key
        queued,=api(path,cookie=a[0])['posts']
        assert queued['state']=='QUEUE' and not queued['releaseId'] and queued['publishDate']==due
        run=await_workflow(key,'waiting')
        assert not calls.exists() or not any(row.split(':')[0]==provider for row in calls.read_text().splitlines())
        request(path,cookie=b[0],status=404)
        pending[provider]=(key,run,text,due,channel,media)
    deadline=time.monotonic()+90
    def verify(provider):
        key,run,text,due,channel,media=pending[provider]
        _,receipt,link=CHANNELS[provider]
        while time.monotonic()<deadline:
            if app.sql("""SELECT state FROM "Post" WHERE id=:'id'""",id=key)!='QUEUE':
                break
            time.sleep(.5)
        saved,=api('/posts/'+key,cookie=a[0])['posts']
        events=calls.read_text().splitlines() if calls.exists() else []
        print('CHANNEL result',provider,saved['state'],[e for e in events if e.split(':')[0]==provider])
        assert saved['state']=='PUBLISHED' and saved['content']==text
        assert saved['releaseId']==receipt and saved['releaseURL']==link
        assert [item['id'] for item in saved['image']]==[item['id'] for item in media]
        assert app.sql("""SELECT count(*) FROM "Post" WHERE "releaseId"=:'receipt'
                        AND "integrationId"=:'channel' AND "publishDate"=:'due'::timestamp
                        AND "organizationId"=:'org' AND "updatedAt">="publishDate" """,
                       receipt=receipt,channel=channel,due=due,org=a[1])=='1'
        assert await_workflow(key,'completed')==run
        results[provider]=dict(receipt=receipt,url=link,media='png' if media else 'text')
        if provider=='listmonk':
            results[provider]['media']='inline'
        if media==[video]:
            results[provider]['media']='h264'
        if provider=='dribbble':
            assert (app.LAB/'paired-shot-validation').read_text().splitlines()==['400x300']
            results[provider]['dimensions']=[400,300]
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
    outcomes=[app.stage('worker receipt '+provider,lambda:verify(provider)) for provider in CHANNELS]
    assert all(outcomes)
    sequences={}
    for provider in CHANNELS:
        expected={
            'instagram':['create','check','publish','link'],
            'instagram-standalone':['create','check','publish','link'],
            'pinterest':['owner','publish'],
            'listmonk':['create','start'],
            'wordpress':['types','publish'],
            'lemmy':['login','publish'],
            'discord':['guild','publish'],
            'dribbble':['read','publish'],
            'reddit':['rate','publish'],
            'youtube':['session','probe','probe','upload'],
            'tiktok':['init','upload','check'],
            'tiktok-business':['create','check','check'],
            'bluesky':['session','publish'],
            'slack':['join','publish','link'],
        }.get(provider,['publish'])
        events=[row.split(':')[-1] if ':' in row else 'publish' for row in calls.read_text().splitlines()
                if row.split(':')[0]==provider]
        if events!=expected:
            print('Unexpected recording sequence',provider,events)
        assert events==expected
        sequences[provider]=events
    assert sum(map(len,sequences.values()))==len(calls.read_text().splitlines())
    capture('PR-FUNC-1620',transport='offline',inline='listmonk',attached=['instagram','instagram-standalone','pinterest'],
            alt='One pixel صورة',multiImage={'provider':'gmb','status':400,'writes':0})
    capture('controlledChannels',transport='offline',grants='synthetic',results=results,
            workerRetries=0,foreign=404,requests=sequences)
