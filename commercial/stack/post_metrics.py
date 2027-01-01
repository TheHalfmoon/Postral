"""Per-post reports from the real Mastodon adapter and a recording local origin."""
import check as app
from journey import api


def metrics(a, b, capture):
    app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,"providerIdentifier",type,token)
               VALUES ('paired-news','990',:'org','News','mastodon','social','unused');
               INSERT INTO "Post" (id,"organizationId","integrationId",content,"group","publishDate",
                                   "updatedAt",state,"releaseId","releaseURL",image)
               SELECT 'report-'||x,:'org','paired-news','Example '||x,'group-'||x,now()-age,now(),
                      'PUBLISHED',x,'https://example.invalid/'||x,'[]'
               FROM (VALUES ('901',interval '2 days'),('902',interval '12 days')) input(x,age);""",org=a[1])
    path='/analytics/paired-news/posts?date='
    windows={}
    for days,expected in [(1,[]),(7,['901']),(30,['901','902'])]:
        items=api(path+str(days),cookie=a[0])
        print('METRICS',days,len(items),[len(item.get('analytics',[])) for item in items])
        assert len(items)==len(expected)
        rows=[]
        for receipt,item in zip(expected,items,strict=True):
            assert item['id']=='report-'+receipt and item['content']=='Example '+receipt
            assert item['releaseURL']=='https://example.invalid/'+receipt
            values={m['label']:int(m['total']) for m in item['analytics']}
            assert values==dict(Favorites=0 if receipt=='901' else 4,Boosts=3,Replies=1)
            rows.append(dict(id=item['id'],url=item['releaseURL'],metrics=values))
        windows[str(days)]=rows
    assert api(path+'30',cookie=b[0])==[]
    assert set((app.LAB/'paired-reads').read_text().splitlines())=={'901','902'}
    capture('SRC-aabefa2539', windows=windows,foreign=[],credentialSent=False)
