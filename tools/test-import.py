"""Run on a disposable synthetic export only."""
import json,sys,tempfile,runpy,sqlite3,subprocess
from pathlib import Path
stage=runpy.run_path('tools/import.py')['stage']
source=Path(sys.argv[1])
with tempfile.TemporaryDirectory() as temp:
 dst=Path(temp)/'test.db'
 result=stage(source,dst)
 assert result['posts']==result['drafts']==2 and result['media_metadata']==1
 cli=[sys.argv[2],'--db',str(dst)]
 snapshot=json.loads(subprocess.check_output(cli+['snapshot']))
 assert {b['name'] for b in snapshot['brands']}=={'Lagon','MedScale'}
 assert {p['body'] for p in snapshot['posts']}=={'صباح الخير','Scheduled test'}
 assert {p['state'] for p in snapshot['posts']}=={'draft'}
 db=sqlite3.connect(dst)
 assert db.execute("select due,original_state from staged_posts where id='p2'").fetchone()==(1896166800,'QUEUE')
 assert db.execute('select path from staged_media').fetchall()==[('sample.png',)]
 db.close()
 try:stage(source,dst)
 except FileExistsError:pass
 else:raise AssertionError('overwrote existing data')
 inp=json.loads(source.read_text('utf8'));inp['posts'][0]['integrationId']='i2'
 bad=Path(temp)/'invalid.json';bad.write_text(json.dumps(inp));alt=Path(temp)/'alt.db'
 try:stage(bad,alt)
 except ValueError:pass
 else:raise AssertionError('accepted account mismatch')
 assert not alt.exists()
 inp['posts'][0]['integrationId']='i1';inp['posts'][0]['image']='[{"id":"m1"}]';bad.write_text(json.dumps(inp))
 assert stage(bad,alt)['quarantined']==1
 print(json.dumps(result,indent=2))
 Path('evidence/P08/migration.json').write_text(json.dumps(dict(result,ar_content=True,wrong_brand_rejected=True,existing_file_protected=True,attachment_held=True),indent=2))
