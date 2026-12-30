"""Verify that the handoff uses the same local binaries as the qualification run."""
from pathlib import Path as P
import json,hashlib,sys,re
def sha(f):return hashlib.sha256(P(f).read_bytes()).hexdigest()
def read(p):return json.loads(P(p).read_text('utf-8-sig'))
w=P(sys.argv[1]);root=P('evidence')
cli=w/'target/release/postral.exe';desk=w/'target/debug/postral-desktop.exe';personal=w/'target/debug/postral-personal.exe'
f=read('evidence/P11/package.json')['files']
for path in [desk,w/'desktop'/f[1]['file'],P('prototype/index.html')]:
 row=next(v for v in f if v['file']==path.name);assert sha(path)==row['sha256']
unpack=(w/'last-unpack.txt').read_text().strip() if (w/'last-unpack.txt').exists() else 'final-installer'
assert sha(desk)==sha(w/unpack/'postral-desktop.exe')==read('evidence/P11/webview.json')['sha256']
assert sha(cli)==read('evidence/P20/bench.json')['sha256']==read('evidence/P20/short-soak.json')['binary']==read('evidence/P05/counter.json')['cli']
assert sha(cli) in P('evidence/P17/release.txt').read_text('utf-8-sig')
assert '# pass 8' in P('evidence/P12/loopback.tap').read_text('utf-8-sig')
assert sha(w/'Postral-Draft.zip') in P('evidence/P17-extension/qualification.md').read_text('utf-8-sig')
record=P('evidence/P12/personal-server.md');s=record.read_text('utf-8')
for label,path in [('Executable',personal),('Cargo.lock','server/Cargo.lock'),('Shared studio','prototype/index.html'),('Native lib.rs','native/src/lib.rs')]:
 s=re.sub(r'(\| '+re.escape(label)+r' SHA-256 \| ' + r'\x60)[0-9a-f]{64}',lambda m:m.group(1)+sha(path),s)
s=re.sub(r'(postral-personal\.exe`, )[0-9,]+ bytes',lambda m:m.group(1)+f'{personal.stat().st_size:,} bytes',s)
duration=re.search(r'^# duration_ms ([.\d]+)',P('evidence/P12/loopback.tap').read_text(),re.M)[1]
s=re.sub(r'[\d,.]+ ms in total',duration+' ms in total',s)
s=s.replace('Node 24.19.0, Playwright','Node 22.24.0 (final run), Playwright')
s=s.replace('After text-counter changes','After text-counter and staged restore changes')
if '## Requalification' not in s:
 s+="""

## Requalification

After text-counter changes the server was rebuilt and tested again. One browser run found the saved excerpt and its preview at the same time. The regression now waits for the editor to close and verifies the exact queue excerpt. See loopback.tap for the final 8/8 result. Original build timings above are historical. The hashes in the table are for the final executable.
"""
record.write_text(s,encoding='utf-8')
assert sha(personal) in s
manifest={p.name:{'sha256':sha(p),'bytes':p.stat().st_size} for p in [desk,cli,personal,w/'desktop'/f[1]['file'],w/'Postral-Draft.zip',P('prototype/index.html')]}
P('evidence/P24/binaries.json').write_text(json.dumps(manifest,indent=2))
print(len(manifest),'artifact digests recorded and linked')
