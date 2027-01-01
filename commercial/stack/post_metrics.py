"""Per-post reports from the real Mastodon adapter and a recording local origin."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import check as app
from journey import HOST, api


def metrics(a, b, capture):
    seen = []
    class Status(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            receipt = self.path.split('/')[-1]
            seen.append((self.path, bool(self.headers.get('Authorization'))))
            if receipt not in ('901','902'):
                self.send_error(404)
                return
            data = json.dumps(dict(id=receipt, favourites_count=0 if receipt=='901' else 4,
                                   reblogs_count=3, replies_count=1)).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    app.sql("""INSERT INTO "Integration" (id,"internalId","organizationId",name,"providerIdentifier",type,token)
               VALUES ('paired-news','990',:'org','News','mastodon','social','unused');
               INSERT INTO "Post" (id,"organizationId","integrationId",content,"group","publishDate",
                                   "updatedAt",state,"releaseId","releaseURL",image)
               SELECT 'report-'||x,:'org','paired-news','Example '||x,'group-'||x,now()-age,now(),
                      'PUBLISHED',x,'https://example.invalid/'||x,'[]'
               FROM (VALUES ('901',interval '2 days'),('902',interval '12 days')) input(x,age);""",org=a[1])
    path='/analytics/paired-news/posts?date='
    with ThreadingHTTPServer((HOST, 4618), Status) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            windows={}
            for days,expected in [(1,[]),(7,['901']),(30,['901','902'])]:
                items=api(path+str(days),cookie=a[0])
                print('METRICS',days,len(items),len(seen),[len(item.get('analytics',[])) for item in items])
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
            assert {url for url,_ in seen}=={'/api/v1/statuses/901','/api/v1/statuses/902'}
            assert not any(auth for _,auth in seen)
            capture('SRC-aabefa2539', windows=windows,foreign=[],credentialSent=False)
        finally:
            server.shutdown()
            thread.join()
