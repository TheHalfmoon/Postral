"""Stage a minimized Organization / Integration / Post / Media export into a NEW profile.
No transferred row can publish. Recurring or ambiguous forms remain quarantined.
"""
import argparse,json,sqlite3,re,os,hashlib
from pathlib import Path
schema=Path(__file__).resolve().parents[1]/'native/migrations/001.sql'
def check(value,reason):
 if not value:raise ValueError(reason)
def key(s):
 check(isinstance(s,str) and re.fullmatch('[a-zA-Z0-9_.-]{1,100}',s),'invalid source identifier')
 return s
def unique(rows):
 data={key(r['id']):r for r in rows}
 check(len(rows)==len(data),'duplicate key')
 return data
def stage(source,dest):
 raw=Path(source).read_bytes()
 data=json.loads(raw)
 check(set(data)=={'organizations','accounts','media','posts','schema'} and data['schema']==1,'unexpected export')
 brands,accounts,media,posts=(unique(data[k]) for k in ['organizations','accounts','media','posts'])
 stats={'sha256':hashlib.sha256(raw).hexdigest(),'organizations':len(brands),'accounts':len(accounts),'media_metadata':len(media),'posts':len(posts),'drafts':0,'quarantined':0,'scheduled':0}
 with open(dest,'xb',opener=lambda p,f:os.open(p,f,0o600)):pass
 db=None
 try:
  db=sqlite3.connect(dest)
  db.executescript("PRAGMA foreign_keys=ON;BEGIN IMMEDIATE;\n"+schema.read_text('utf8')+"""
  CREATE TABLE staged_accounts(id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), provider TEXT NOT NULL, disabled INTEGER NOT NULL);
  CREATE TABLE staged_media(id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), path TEXT NOT NULL, bytes INTEGER NOT NULL, status TEXT NOT NULL);
  CREATE TABLE staged_posts(id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), integration TEXT NOT NULL REFERENCES staged_accounts(id), original_state TEXT NOT NULL,due INTEGER NOT NULL,content TEXT NOT NULL,parent TEXT REFERENCES staged_posts(id) DEFERRABLE INITIALLY DEFERRED,group_id TEXT NOT NULL,media TEXT,interval_days INTEGER,decision TEXT NOT NULL);
  """)
  for b,r in brands.items():
   check(0<len(r['name'].strip())<=80,'invalid organization')
   db.execute("INSERT INTO brands VALUES(?,?)",(b,r['name']))
  for i,r in accounts.items():
   check(set(r)=={'id','organizationId','providerIdentifier','disabled'},'unexpected account field')
   db.execute("INSERT INTO staged_accounts VALUES(?,?,?,?)",(i,key(r['organizationId']),r['providerIdentifier'],int(r['disabled'])))
  for i,r in media.items():
   db.execute("INSERT INTO staged_media VALUES(?,?,?,?,?)",(i,key(r['organizationId']),r['path'],r['fileSize'],r['status']))
  for i,r in posts.items():
   b=key(r['organizationId']);account=key(r['integrationId']);a=accounts[account];provider=a['providerIdentifier']
   check(a['organizationId']==b,'cross-brand account mapping')
   if r['parentPostId']:check(posts[key(r['parentPostId'])]['organizationId']==b,'cross-brand parent')
   body=r['content']
   check(type(r['due']) is int and r['state'] in ('DRAFT','QUEUE','PUBLISHED','ERROR'),'invalid schedule')
   eligible=(r['state'] in ('DRAFT','QUEUE') and not a['disabled'] and not r['parentPostId'] and not r['intervalInDays'] and r['image'] in (None,'','[]') and provider in ('x','threads') and body.strip() and '\0' not in body and len(body)<=(140 if provider=='x' else 500))
   decision='drafts' if eligible else 'quarantined'
   db.execute("INSERT INTO staged_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)",(i,b,account,r['state'],r['due'],body,r['parentPostId'],r['group'],r['image'],r['intervalInDays'],decision))
   stats[decision]+=1
   if eligible:
    db.execute("INSERT INTO posts(brand,id,account,original,body) VALUES(?,?,?,?,?)",(b,i,provider,body,body))
  check(not db.execute('PRAGMA foreign_key_check').fetchall(),'orphaned row')
  for table,kind in [('brands','organizations'),('staged_accounts','accounts'),('staged_media','media_metadata'),('staged_posts','posts'),('posts','drafts')]:
   check(db.execute('select count(*) from '+table).fetchone()[0]==stats[kind],'count mismatch')
  check(db.execute("select count(*) from posts where state!='draft'").fetchone()[0]==0,'unexpected active state')
  db.commit()
 except BaseException:
  if db:db.rollback();db.close()
  Path(dest).unlink(missing_ok=True)
  raise
 else:db.close()
 return stats
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('source',type=Path);parser.add_argument('destination',type=Path)
 a=parser.parse_args()
 try:result=stage(a.source,a.destination)
 except (KeyError,OSError,sqlite3.Error,TypeError,ValueError):parser.exit(1,'Import rejected. Check the source relationships, format and unused target path.\n')
 print(json.dumps(result,indent=2))
