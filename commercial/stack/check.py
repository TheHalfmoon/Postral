"""Execute only under run.sh on the ephemeral hosted runner."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess as sp
import sys
import time
import traceback

import asyncio
from health import sample
from browser import exercise
from journey import HOST, WEB, api, closed_payments, draft, mailbox, owner, page, preflight, quotes, request, trial

ROOT = Path.cwd()
LAB = Path.home()
BIN = ROOT / "node_modules/.bin"
TEMPORAL = LAB / "temporal"
FAILED = []
PROCESSES = {}


def stage(label, fn):
    """Record independent checks. Suppress all application responses and raw log lines."""
    print(f"CHECK {label}")
    before = time.monotonic()
    try:
        result = fn()
    except Exception as error:
        FAILED.append(label)
        where = [f"{Path(f.filename).name}:{f.lineno}" for f in traceback.extract_tb(error.__traceback__)
                 if Path(f.filename).name in ("journey.py", "check.py", "browser.py", "paired.py", "post_metrics.py", "sdk_pair.py",
                                              "billing_pair.py", "boundaries.py", "developer_pair.py", "delivery_pair.py",
                                              "content_limits.py", "channel_pair.py", "clip_pair.py", "ai_pair.py", "shared_clients.py")]
        print(f"FAIL {label} | {type(error).__name__} | {' > '.join(where)}")
        return None
    print(f"PASS {label} | {time.monotonic() - before:.1f}s")
    return result if result is not None else True


def diagnostics(name):
    # Print only stable diagnostic categories and code locations, never offending lines.
    path = LAB / (name + ".log")
    if not path.exists():
        return
    text = re.sub(r"\x1b\[[0-9;]*m", "", path.read_text(errors="replace")[-256000:])
    categories = set(re.findall(
        r"\b(?:TS\d{4,5}|P\d{4}|E[A-Z]{3,20}|MODULE_NOT_FOUND|ERR_[A-Z_]+|"
        r"TypeError|ReferenceError|SyntaxError|RangeError|PrismaClientInitializationError|"
        r"Cannot find module|Module not found|Failed to compile|JavaScript heap out of memory)\b", text))
    files = re.findall(r"(?:apps|libraries)/[A-Za-z0-9._/-]+\.tsx?:\d+:\d+", text)
    for step in re.findall(r"^FAILED_BROWSER (launch|login|register|duplicate|new|activation|email|submit|status|message) ", text, re.M):
        print("FAILED_BROWSER",step)
    if name=='web' and 'ENOENT' in categories:
        print('WEB missing stylesheet', 'default-stylesheet.css' in text)
    if categories or files:
        print(name, sorted(categories)[:10], files[:5])


def run(name, args, *, cwd=ROOT, timeout=60, env=None):
    with (LAB / (name + ".log")).open("wb") as log:
        process = sp.run(args, cwd=cwd, stdout=log, stderr=sp.STDOUT, timeout=timeout, env=env)
    if process.returncode:
        print(name, "exit", process.returncode)
        diagnostics(name)
        process.check_returncode()


def start(name, args, ready, *, cwd=LAB, timeout=100, env=None):
    with (LAB / (name + ".log")).open("ab") as log:
        process = sp.Popen(args, cwd=cwd, stdout=log, stderr=sp.STDOUT, env=env)
    PROCESSES[name] = process
    deadline = time.monotonic() + timeout
    while process.poll() is None and time.monotonic() < deadline:
        try:
            if ready():
                return
        except (OSError, sp.SubprocessError, AssertionError):
            pass
        time.sleep(1)
    print(name, "exit", process.poll())
    diagnostics(name)
    raise RuntimeError("Service not ready")


def stop(name):
    process = PROCESSES.pop(name)
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=10)
        except sp.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


def resources():
    # Process CPU seconds for services retained throughout the browser flow.
    ticks = os.sysconf("SC_CLK_TCK")
    data = {}
    for name, process in PROCESSES.items():
        if process.poll() is None:
            fields = Path(f"/proc/{process.pid}/stat").read_text().rsplit(")", 1)[1].split()
            data[name] = (process.pid, (int(fields[11]) + int(fields[12])) / ticks)
    return (time.monotonic(), data, int(sql("SELECT pg_database_size(current_database());")),
            sum(p.stat().st_size for p in (LAB / "uploads").rglob("*") if p.is_file()))


def sql(statement, **variables):
    args = ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1"]
    for key, value in variables.items():
        args += ["-v", f"{key}={value}"]
    return sp.check_output(args, input=statement, text=True, stderr=sp.DEVNULL, timeout=20).strip()


def configure():
    if not __debug__ or os.getpid() != 1 or os.geteuid() == 0:
        raise RuntimeError("Requires unprivileged namespace init")
    assert re.fullmatch(r"/tmp/postral-cloud\.[a-zA-Z0-9]{8}", str(LAB))
    assert [name for _, name in socket.if_nameindex()] == ["lo"]
    for port in (3000, 3002, 4200, 4300, 5432, 6379, 7233, 2525, 11434):
        with socket.socket() as sock:
            sock.bind((HOST, port))
    (LAB / "uploads").mkdir()
    os.environ.update(
        CI="true", POSTRAL_CLOUD_PREVIEW="1", NODE_ENV="production", POSTRAL_LOW_MEMORY="1", RAYON_NUM_THREADS="2",
        NODE_OPTIONS="--max-old-space-size=6144", NEXT_TELEMETRY_DISABLED="1",
        CHECKPOINT_DISABLE="1", PRISMA_HIDE_UPDATE_MESSAGE="true",
        FRONTEND_URL=WEB, NEXT_PUBLIC_FRONTEND_URL=WEB, MAIN_URL=WEB,
        NEXT_PUBLIC_BACKEND_URL="http://127.0.0.1:3000", BACKEND_INTERNAL_URL="http://127.0.0.1:3000",
        DATABASE_URL="postgresql://cw02@127.0.0.1:5432/postral",
        PGHOST=HOST, PGPORT="5432", PGUSER="cw02", PGDATABASE="postral",
        REDIS_URL="redis://127.0.0.1:6379", TEMPORAL_ADDRESS="127.0.0.1:7233",
        TEMPORAL_NAMESPACE="default", STORAGE_PROVIDER="local", UPLOAD_DIRECTORY=str(LAB / "uploads"),
        NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY="/uploads",
        # All social queues stay off. The retained worker runs main and the email queues.
        EXCLUDE_QUEUE=",".join(sorted({p.split("-")[0] for file in
            (ROOT / "libraries/nestjs-libraries/src/integrations/social").glob("*.provider.ts")
            for p in re.findall(r"^\s*(?:override )?identifier = '([^']+)'", file.read_text(), re.M)})),
        EMAIL_PROVIDER="nodemailer", EMAIL_HOST=HOST, EMAIL_PORT="2525", EMAIL_SECURE="false",
        EMAIL_FROM_NAME="Postral Test", EMAIL_FROM_ADDRESS="mail@example.invalid",
        EMAIL_USER="cw02", EMAIL_PASS=secrets.token_hex(12), JWT_SECRET=secrets.token_hex(32))
    assert "threads" in os.environ["EXCLUDE_QUEUE"].split(",")


def database(*, commercial=True):
    run("initdb", ["initdb", "-D", LAB / "db", "-U", "cw02", "--auth=trust",
                   "--locale=C", "--encoding=UTF8"])
    run("postgres", ["pg_ctl", "-D", LAB / "db", "-l", LAB / "postgres-server.log",
                     "-o", f"-k {LAB} -h {HOST} -p 5432", "-w", "start"])
    run("createdb", ["createdb", "--maintenance-db=postgres", "postral"])
    assert sql("SHOW data_directory;") == str(LAB / "db")
    run("schema", ["psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-1", "-f", LAB / "schema.sql"])
    assert sql('SELECT count(*) FROM "Organization";') == "0"
    if not commercial:
        return
    for migration in sorted(Path("commercial/db").glob("[0-9][0-9][0-9].sql")):
        run("commercial-schema-" + migration.stem, ["psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-f", str(migration)])
    seed = sp.check_output(["python3", "-B", "commercial/db/seed.py"], stderr=sp.DEVNULL,
                           timeout=30, text=True)
    sql(seed)
    assert sql("SELECT count(*) FROM postral.catalog;") == "1"


def redis():
    start("redis", [LAB / "redis/usr/bin/redis-server", "--bind", HOST, "--port", "6379",
                    "--save", "", "--appendonly", "no"],
          lambda: sp.check_output(["redis-cli", "-h", HOST, "ping"],
                                  timeout=3, stderr=sp.DEVNULL).strip() == b"PONG")


def temporal():
    start("temporal", [TEMPORAL, "server", "start-dev", "--ip", HOST, "--headless"],
          lambda: sp.call([TEMPORAL, "operator", "namespace", "describe", "--namespace", "default"],
                          timeout=5, stdout=sp.DEVNULL, stderr=sp.DEVNULL) == 0)


def monitored(role):
    probe = ROOT / 'commercial/stack/origins.cjs'
    return dict(os.environ, POSTRAL_ORIGIN_PROBE=role,
                NODE_OPTIONS=os.environ['NODE_OPTIONS'] + ' --require="' + str(probe) + '"')


def locations():
    allowed = {'started', '2525', '3000', '3002', '4200', '4300', '5432',
               '6379', '7233', '11434', 'other-loopback'}
    for role, required in [('backend', {'11434'}), ('orchestrator', {'2525'}), ('frontend', set())]:
        seen = set((LAB / (role + '.origins')).read_text().splitlines())
        assert seen <= allowed | {'invalid', 'external', 'upstream'}
        print('Runtime destinations', role, sorted(seen))
        assert 'started' in seen and required <= seen and seen <= allowed


def nest(name, *, studio=False):
    args = ["node", "--experimental-require-module", f"dist/apps/{name}/src/main.js"]
    ready = (lambda: api("/auth/can-register")["register"] is True) if name == "backend" else (
        lambda: api("/health/status", port=3002)["status"] == "ok")
    env = monitored(name)
    if studio:
        env.update(POSTRAL_STUDIO_MODEL="postral-test", POSTRAL_STUDIO_OFFLINE="1")
    start(name, args, ready, cwd=ROOT / "apps" / name, env=env)


def web():
    start("frontend", [BIN / "next", "start", "-H", HOST, "-p", "4200"],
          lambda: request("/auth/login", port=4200)[0], cwd=ROOT / "apps/frontend", env=monitored("frontend"))
    page("/auth/login", ["Postral Login"])
    page("/auth", ["Postral Register"])
    _, headers = request("/launches", port=4200, status=307)
    assert headers["Location"].endswith("/auth")


def worker(messages, suffix=''):
    email = {"to": f"worker{suffix}@example.invalid", "subject": "CW02 worker",
             "html": "Loopback only", "addTo": "top"}
    run("worker"+suffix, [TEMPORAL, "workflow", "execute", "--workflow-id", f"cw02-test-mail{suffix}",
                   "--type", "sendSingleEmailWorkflow", "--task-queue", "main",
                   "--input", json.dumps(email)], timeout=90)
    captured, = [m for m in messages if m["To"] == email["to"]]
    assert captured["Subject"] == email["subject"]


def queue_sample(messages):
    from concurrent.futures import ThreadPoolExecutor
    from collections import Counter
    # Separate workflow IDs and log files per client. All recipients stay in Inbox.
    suffixes = [f"-throughput-{i}" for i in range(16)]
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda suffix: worker(messages,suffix), suffixes))
    elapsed = time.monotonic()-start
    counts = Counter(m["To"] for m in messages)
    assert all(counts[f"worker{s}@example.invalid"]==1 for s in suffixes)
    print("QUEUE_SAMPLE",json.dumps(dict(workflows=len(suffixes),clients=4,
          elapsed_seconds=round(elapsed,3),completions_per_second=round(len(suffixes)/elapsed,3))))


def restore_cloud():
    """Restore the lab into a distinct empty database. Keep the old database untouched."""
    assert os.getpid()==1 and os.geteuid()!=0 and os.environ['PGDATABASE']=='postral'
    assert socket.if_nameindex()==[(1,'lo')]
    started=time.monotonic()
    stop('backend')
    stop('orchestrator')
    previous=sql("SELECT current_database(),postral.instance_id();")
    backup=LAB/'cloud.dump'
    assert not backup.exists()
    try:
        run('snapshot', ['pg_dump','-Fc','--file',backup,'postral'])
        run('new-db', ['createdb','-T','template0','recovered'])
        run('restore', ['pg_restore','--exit-on-error','--single-transaction','-d','recovered',backup])
        size=backup.stat().st_size
    finally:
        backup.unlink(missing_ok=True)
    os.environ['PGDATABASE']='recovered'
    os.environ['DATABASE_URL']=os.environ['DATABASE_URL'].rsplit('/',1)[0]+'/recovered'
    active=sql("SELECT current_database(),postral.instance_id();")
    assert previous.startswith('postral|') and active.startswith('recovered|')
    assert active.split('|')[1]!=previous.split('|')[1]
    nest('orchestrator')
    nest('backend')
    check_dependencies()
    print('CLOUD_RESTORE',json.dumps(dict(seconds=round(time.monotonic()-started,2),bytes=size)))


def restart(*, studio=False):
    started=time.monotonic()
    stop("backend")
    run("postgres-restart", ["pg_ctl", "-D", LAB / "db", "-l", LAB / "postgres-server.log",
                             "-m", "fast", "-w", "restart"])
    nest("backend", studio=studio)
    print("RECOVERY_SECONDS backend and database",round(time.monotonic()-started,3))


@contextmanager
def studio_protocol():
    """Check the offline Ollama request boundary. No inference or customer input logging."""
    languages = []

    class Chat(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            try:
                self.connection.settimeout(5)
                size = int(self.headers['Content-Length'])
                assert 0 < size <= 65536 and self.path == '/api/chat'
                assert self.headers.get_content_type() == 'application/json'
                payload = json.loads(self.rfile.read(size))
                assert payload['model'] == 'postral-test' and payload['stream'] is False
                assert payload['options'] == {'num_predict': 768}
                system, user = payload['messages']
                assert system['role'] == 'system' and user['role'] == 'user'
                assert set(json.loads(user['content'])) == {'text', 'voice', 'platform'}
                fields=json.loads(user['content'])
                if fields['text'].startswith('Workspace test '):
                    task=fields['text'].split()[2]
                    expected={'summary':'Summarize the source','repurpose':'Repurpose the source',
                              'tone':'Rewrite the source','caption':'Write a caption',
                              'accessibility':'Review accessibility','quality':'Review editorial quality',
                              'altText':'Suggest concise alternative text','thread':'Propose a numbered thread',
                              'hashtags':'Suggest up to five','translate':'Translate the text',
                              'adapt':'Adapt the draft','rewrite':'Edit the supplied draft'}
                    assert fields['platform']=='Threads' and fields['voice']=='Friendly'
                    assert system['content'].startswith(expected[task])
                else:
                    assert 'campaign drafts' in system['content'] and 'Do not schedule' in system['content']
                    assert 'separated by one blank line' in system['content']
                language, = [lang for lang in ('English', 'Arabic') if 'in ' + lang + '.' in system['content']]
            except Exception:
                languages.append('invalid')
                self.send_error(400)
                return
            languages.append(language)
            result = 'مسودة تجريبية للمراجعة' if language == 'Arabic' else 'Synthetic draft for review'
            if json.loads(user['content'])['text'].startswith('Three proposals '):
                result = '\n\n'.join(f'{result} {i}' for i in (1, 2, 3))
            body = json.dumps({'done': True, 'message': {'role': 'assistant', 'content': result}}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with ThreadingHTTPServer((HOST, 11434), Chat) as httpd:
        thread = Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            yield languages
        finally:
            httpd.shutdown()
            thread.join()


def sustained(a, b, resume):
    """Read and update preferences through a worker interruption on isolated loopback."""
    from concurrent.futures import ThreadPoolExecutor
    from journey import calendar, MARKER
    import math
    import threading

    start, before, db, media = resources()
    clock = time.monotonic
    began = clock()
    duration = 240
    events = [threading.Event() for _ in range(5)]

    def writer():
        path = '/settings/shortlink'
        baseline = {'shortlink':'ASK'}
        assert api(path,cookie=a[0]) == api(path,cookie=b[0]) == baseline
        samples = []
        try:
            while clock() - began < duration:
                preference = {'shortlink':'YES' if len(samples)%2==0 else 'NO'}
                t = clock()
                request(path,body=preference,cookie=a[0],status=201)
                assert api(path,cookie=a[0]) == preference
                assert api(path,cookie=b[0]) == baseline
                samples.append(('preferenceRoundTrip',t,clock()))
                events[4].set()
                time.sleep(.75)
        finally:
            request(path,body=baseline,cookie=a[0],status=201)
            assert api(path,cookie=a[0]) == api(path,cookie=b[0]) == baseline
        return samples

    def client(index):
        cookie, org = (a,b)[index % 2]
        samples = []
        while clock() - began < duration:
            t = clock()
            if (len(samples) + index//2) % 2:
                assert api('/user/self',cookie=cookie)['orgId']==org
                route = 'profile'
            else:
                rows = calendar(cookie,'01')
                if org == a[1]:
                    row, = rows
                    assert row['c']==MARKER and row['s']=='DRAFT'
                else:
                    assert not rows
                route = 'calendar'
            samples.append((route,t,clock()))
            events[index].set()
            time.sleep(.25)
        return samples

    with ThreadPoolExecutor(max_workers=5) as pool:
        futures = [pool.submit(client,i) for i in range(4)] + [pool.submit(writer)]
        assert all(event.wait(10) for event in events)
        time.sleep(25)
        interrupted = clock()
        resume()
        recovered = clock()
        observations = [f.result() for f in futures]
    elapsed = clock()-began
    assert elapsed >= duration
    for series in observations:
        assert any(end < interrupted for _,_,end in series)
        assert any(interrupted < t < end < recovered for _,t,end in series)
        assert any(t > recovered for _,t,_ in series)
    stats = {}
    for name in ('profile','calendar','preferenceRoundTrip'):
        ms = sorted(1000*(end-t) for series in observations for route,t,end in series if route==name)
        assert len(ms)>=120
        stats[name] = dict(count=len(ms),p95_ms=round(ms[math.ceil(.95*len(ms))-1],2),
                           maximum_ms=round(ms[-1],2))
    _, after, db_end, media_end = resources()
    assert before['backend'][0]==after['backend'][0]
    print('SUSTAINED',json.dumps(dict(seconds=round(elapsed,2),clients=5,tenants=2,
          worker_drill_seconds=round(recovered-interrupted,2),routes=stats,
          backend_cpu_seconds=round(after['backend'][1]-before['backend'][1],2),
          database_delta_bytes=db_end-db,uploads_delta_bytes=media_end-media),sort_keys=True))


def burst(a, b):
    """Short, read-only loopback measurement, never a production capacity forecast."""
    from concurrent.futures import ThreadPoolExecutor

    def read(account):
        cookie, org = account
        start = time.monotonic()
        profile = api('/user/self', cookie=cookie)
        assert profile['orgId'] == org
        return (time.monotonic() - start) * 1000

    def resident():
        # The backend process only. Workers and PostgreSQL are separate processes.
        pid = PROCESSES['backend'].pid
        stats = Path(f'/proc/{pid}/status').read_text()
        return int(re.search(r'^VmRSS:\s+(\d+) kB', stats, re.M).group(1))

    for concurrent in (1, 4):
        before = resident()
        start = time.monotonic()
        with ThreadPoolExecutor(max_workers=concurrent) as pool:
            ms = sorted(pool.map(read, [a,b] * 50))
        assert len(ms) == 100
        print("PROFILE_READ",json.dumps(dict(clients=concurrent, requests=len(ms),
              elapsed_ms=round(1000*(time.monotonic()-start)), p50_ms=round(ms[49],2),
              p95_ms=round(ms[94],2), max_ms=round(ms[-1],2), rss_before_kib=before,
              rss_after_kib=resident()),sort_keys=True))


def browser_checks(messages, other):
    # HTTP trial already checked default-off. Only the disposable Nest service
    # receives test settings, including after the browser's restart drill.
    with studio_protocol() as languages:
        stop("backend")
        nest("backend", studio=True)
        def media():
            return int(sql('SELECT coalesce(sum(octet_length(payload)),0) FROM postral.workspace_media;'))
        before=media()
        exercise(messages, other, sql, lambda: restart(studio=True))
        after=media()
        assert after>before
        print("CLOUD_MEDIA",json.dumps(dict(before_bytes=before,after_bytes=after,
                                            retained_delta_bytes=after-before)))
        assert sorted(languages) == ['Arabic'] * 10 + ['English'] * 10


def check_dependencies(*expected_down):
    result = asyncio.run(sample())
    print(json.dumps(result, separators=(",", ":")))
    failed = {row["service"] for row in result["checks"] if row["state"] != "ok"}
    if failed != set(expected_down):
        raise RuntimeError("Unexpected service availability")


def main():
    if not stage("isolated namespace and free ports", configure):
        return
    os.environ['POSTRAL_PREVIEW_OFFER']=json.dumps(dict(
            version=json.loads((ROOT/'libraries/helpers/src/commercial/catalog.json').read_bytes())['version'],
            plan='business',cycle='monthly',code='LAB-15',percent=15,
            starts='2020-01-01T00:00:00Z',ends='2099-01-01T00:00:00Z'))
    # Keep these independent checks off the application configuration.
    test_env = {key: os.environ[key] for key in ("PATH", "LANG", "HOME", "TMPDIR", "TZ")}
    test_env["NODE_ENV"] = "test"
    stage("English and Arabic marketing routes and catalog prices over loopback HTTP",
          lambda: run("marketing", ["node", "--test", "marketing/test.mjs"], env=test_env))
    stage("illustrative pricing scenarios", lambda: run("economics",
          ["python3", "-B", "commercial/economics/model.py", "--check"], env=test_env))
    stage("offline payment controls", lambda: run("payments",
          ["node", "commercial/payment/verify.cjs"], env=test_env))
    stage("Cloud UI and analytics tests", lambda: run("ui-tests", [
        "node", "--experimental-strip-types", "--test", "--test-concurrency=1",
        "commercial/analytics/report.test.mjs", "commercial/studio/test.cjs", "commercial/console/test.cjs", "commercial/reviews/test.cjs", "commercial/history/test.cjs"
    ], env=test_env))
    stage("No social dispatch from Cloud holds", lambda: run("held",
          ["node", "commercial/db/held-test.cjs"], env=test_env))
    stage("Provider contract regression tests", lambda: run("providers",
          ["node", "commercial/providers/check.cjs", "--check"], env=test_env))
    builds = {}
    for name in ("backend", "orchestrator", "frontend"):
        command = [BIN / "next", "build", "--webpack"] if name == "frontend" else [BIN / "nest", "build"]
        builds[name] = stage(name + " production build",
                             lambda: run("build-" + name, command, cwd=ROOT / "apps" / name, timeout=1100))
    services = [stage("PostgreSQL Prisma and Cloud schema with seeded catalog", database), stage("Redis PONG", redis),
                stage("Temporal development namespace", temporal)]
    with mailbox() as messages:
        if builds["frontend"]:
            builds["frontend"] = stage("Next login, registration and anonymous calendar redirect", web)
        if not all(services):
            return
        backend = builds["backend"] and stage("Nest registration policy", lambda: nest("backend"))
        if builds["orchestrator"] and stage("orchestrator health", lambda: nest("orchestrator")):
            stage("Temporal main and priority email queues to local SMTP", lambda: worker(messages))
            stage("Concurrent mail queue with exact recipient counts", lambda: queue_sample(messages))
            if backend and builds["frontend"]:
                stage("Cloud dependency health", check_dependencies)
        if backend:
            stage("trial CORS preflight from Next origin", preflight)
            a = stage("first account", lambda: owner("a", messages))
            b = stage("second account", lambda: owner("b", messages))
            if a:
                stage("Nest pricing quotes match the catalog and disable checkout", lambda: quotes(a[0]))
                stage("Billing mutations and webhook intake reject requests", lambda: closed_payments(a[0]))
            if a and builds["frontend"]:
                stage("Next authenticated calendar HTML",
                      lambda: page("/launches", ["Postral Launches", "Postral Calendar"], a[0]))
                stage("Next authenticated billing HTML",
                      lambda: page("/billing", ["Postral Billing"], a[0]))
            if a and b:
                stage("Creator trial retry, single workspace and unaffected second tenant",
                      lambda: trial(a, b))
                stage("authenticated draft and tenant calendars before and after Nest and PostgreSQL restart",
                      lambda: draft(a, b, sql, restart))
            if a and b and "orchestrator" in PROCESSES:
                stage("Authenticated tenant read burst",lambda:burst(a,b))
                def resume():
                    stop("orchestrator")
                    if builds["frontend"]:
                        stage("Health detects stopped worker", lambda: check_dependencies("orchestrator"))
                    nest("orchestrator")
                    if builds["frontend"]:
                        stage("Health detects worker recovery", check_dependencies)
                    worker(messages, "-again")
                    assert api("/user/self", cookie=a[0])["orgId"] == a[1]
                    assert api("/user/self", cookie=b[0])["orgId"] == b[1]
                stage("Temporal worker restart, fresh mail and both customer sessions", lambda:sustained(a,b,resume))
            if b and builds["frontend"]:
                start_time, processes, db, media = resources()
                stage("Chromium customer journeys through Next, Nest and PostgreSQL",
                      lambda: browser_checks(messages, b))
                end_time, current, db_end, media_end = resources()
                cpu = {name: round(value - processes[name][1], 3)
                       for name, (pid, value) in current.items()
                       if name in processes and processes[name][0] == pid}
                print("USAGE browser flow", json.dumps(dict(seconds=round(end_time-start_time, 2),
                      service_cpu_seconds=cpu, database_delta_bytes=db_end-db,
                      uploads_delta_bytes=media_end-media), sort_keys=True))
            if a and b:
                from shared_clients import exercise_grant
                stage("CG22 shared approval, queue and revocation", lambda: exercise_grant(a,b,sql,restart,restore_cloud))
        stage("Runtime destinations of frontend, backend and worker", locations)
        for name, process in PROCESSES.items():
            if process.poll() is not None:
                print("FAIL premature exit", name)
                diagnostics(name)
                FAILED.append(name)


if __name__ == "__main__":
    try:
        main()
    finally:
        for name in reversed(list(PROCESSES)):
            stop(name)
        if (LAB / "db/postmaster.pid").exists() and os.getpid() == 1 and not os.geteuid() == 0:
            run("shutdown", ["pg_ctl", "-D", LAB / "db", "-m", "fast", "-w", "stop"])
    if FAILED:
        print("FAILED checks:", ", ".join(FAILED))
        sys.exit(1)
    print("CW02 browser, HTTP and service checks passed. No external delivery or real payment.")
