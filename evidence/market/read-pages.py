"""Refresh primary-page metadata with Python 3. Invoke with --preview for a terminal review."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json, re, sys, subprocess
from pathlib import Path
from urllib.request import Request, urlopen

PAGES = {
    'B': 'https://buffer.com/pricing',
    'H': 'https://www.hootsuite.com/plans',
    'S': 'https://sproutsocial.com/pricing/',
    'L': 'https://later.com/pricing/',
    'M': 'https://metricool.com/pricing/',
    'SB': 'https://socialbee.com/pricing/',
    'P': 'https://publer.com/pricing',
    'PL': 'https://planable.io/pricing/',
    'T': 'https://typefully.com/pricing',
    'SP': 'https://www.socialpilot.co/plans',
    'A': 'https://www.agorapulse.com/pricing/',
    'Z': 'https://postiz.com/pricing',
    'ZA': 'https://docs.postiz.com/public-api',
    'ZQ': 'https://docs.postiz.com/quickstart',
    'TH': 'https://typefully.com/',
    'TD': 'https://typefully.com/docs',
    'ZM': 'https://docs.postiz.com/llms.txt',
    'PD': 'https://planable.io/',
    'ZR': 'https://docs.postiz.com/general/approvals.md',
    'ZG': 'https://docs.postiz.com/general/channels/customers.md',
    'ZC': 'https://docs.postiz.com/self-host/configuration/clipping.md',
    'ZE': 'https://docs.postiz.com/self-host/configuration/polotno.md',
    'ZP': 'https://docs.postiz.com/self-host/providers/overview.md',
    'ZV': 'https://docs.postiz.com/general/analytics.md',
    'TZ': 'https://support.typefully.com/',
}

class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.depth, self.title, self.in_title = [], 0, '', False
    def handle_starttag(self, tag, attrs):
        if tag in ('script','style','svg','noscript','template'):
            self.depth += 1
        if tag == 'title':
            self.in_title = True
    def handle_endtag(self, tag):
        if tag in ('script','style','svg','noscript','template'):
            self.depth = max(0,self.depth-1)
        if tag == 'title':
            self.in_title = False
    def handle_data(self,data):
        if not self.depth and data.strip():
            self.parts.append(' '.join(data.split()))
            if self.in_title:
                self.title += data.strip()

def get(item):
    code,url = item
    out = dict(id=code, url=url, utc=datetime.now(timezone.utc).isoformat())
    try:
        req = Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; PublicDocumentationReview/1.0)'})
        if '--curl' in sys.argv:
            raw = subprocess.check_output(['curl.exe','--max-time','28','-LsSf','-w','\n%{http_code} %{url_effective}',url])
            data,info = raw.rsplit(b'\n',1)
            status,final = info.decode().split(' ',1)
            out.update(final=final,status=int(status),client='curl.exe',bytes_read=len(data),sha256=sha256(data).hexdigest())
        else:
            with urlopen(req,timeout=18) as r:
                data = r.read(6_000_000)
                out.update(final=r.url, status=r.status, date_header=r.headers.get('Date'),
                           bytes_read=len(data), sha256=sha256(data).hexdigest())
        if data:
            parser = Text()
            parser.feed(data.decode('utf8','replace'))
            page = ' '.join(parser.parts)
            out.update(title=parser.title, characters=len(page))
            features = ['onboarding','calendar','bulk','CSV','workflow','approval','team',
                        'client','brand','workspace','inbox','listening','analytics','report',
                        'API','mobile','iOS','Android','video','library','AI','campaign','automation']
            out['literal_terms_only'] = [w for w in features if re.search(r'\b'+w+r's?\b',page,re.I)]
            if '--preview' in sys.argv:
                if '--skip' in sys.argv:
                    page = page[int(sys.argv[sys.argv.index('--skip')+1]):]
                if '--match' in sys.argv:
                    page = ' / '.join(m.group(0) for m in re.finditer('.{0,65}(?:'+sys.argv[sys.argv.index('--match')+1]+').{0,115}',page,re.I))
                print(code, page[:int(sys.argv[sys.argv.index('--preview')+1])],flush=True)
    except Exception as exc:
        out['error'] = str(exc)
        print(code,str(exc),flush=True)
    return out

if __name__ == '__main__':
    selected = {k:v for k,v in PAGES.items() if '--ids' not in sys.argv or k in sys.argv[sys.argv.index('--ids')+1].split(',')}
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(get,selected.items()))
    if '--save' in sys.argv:
        target = Path(__file__).with_name(sys.argv[sys.argv.index('--save')+1])
        with target.open('x',encoding='utf8') as f:
            json.dump(results, f, ensure_ascii=False, indent=2)
            f.write('\n')
