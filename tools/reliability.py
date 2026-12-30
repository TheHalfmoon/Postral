"""Offline P20 load and recovery checks. Pass an already-built v2 owner CLI."""
import hashlib
import json
import os
import platform
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from collections import Counter
from contextlib import closing, ExitStack
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAMES = ("MedScale", "Addat", "Lagon", "Ascout", "Montral", "Ecra", "Postral")
DRAFTS, FUTURE = 10_000, 100_000
TOTAL = DRAFTS + FUTURE
TIMEOUT = 60


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def fixture(i, brands, tomorrow):
    text = f"{NAMES[i % len(brands)]} item {i}"
    return (brands[i % len(brands)], str(i), ("x", "threads")[i % 2], text, text,
            0 if i < DRAFTS else tomorrow + i, "draft" if i < DRAFTS else "scheduled")


def compare_copies(db, backup, restored):
    """Check all saved rows, permitting only the documented restore changes."""
    db.execute("ATTACH DATABASE ? AS saved", (str(backup),))
    db.execute("ATTACH DATABASE ? AS recovered", (str(restored),))
    # CLI verify has checked exact cardinalities. Each comparison includes primary keys.
    for table in ("brands", "posts", "audit", "revisions"):
        query = f"SELECT * FROM main.{table} EXCEPT SELECT * FROM saved.{table}"
        check(db.execute(query).fetchone() is None, f"backup changed {table}")
        if table != "posts":
            query = f"SELECT * FROM main.{table} EXCEPT SELECT * FROM recovered.{table}"
            check(db.execute(query).fetchone() is None, f"restore lost {table}")
    query = """
        SELECT brand,id,account,original,body,at,
          CASE WHEN state IN ('scheduled','claimed') THEN 'uncertain' ELSE state END,
          rev + (state IN ('scheduled','claimed')),NULL,attempt,local_zone,local_wall,offset_seconds
        FROM main.posts EXCEPT SELECT * FROM recovered.posts"""
    check(db.execute(query).fetchone() is None, "restore changed content or failed to fence")
    missing = db.execute("""
        SELECT brand,id,rev+1,attempt FROM main.posts WHERE state IN ('scheduled','claimed')
        EXCEPT SELECT brand,id,rev,attempt FROM recovered.audit
        WHERE event='uncertain' AND sequence > (SELECT max(sequence) FROM main.audit)
    """).fetchone()
    check(missing is None, "missing restore audit event")


def exercise(exe, home):
    source, backup, restored = (home / name for name in ("source.db", "backup.db", "restored.db"))
    env = {k: v for k, v in os.environ.items() if k.upper() in ("WINDIR", "SYSTEMROOT")}
    env.update(TMP=str(home), TEMP=str(home), TMPDIR=str(home))
    options = dict(cwd=home, env=env, encoding="utf-8", stdout=subprocess.PIPE,
                   stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

    def cli(*args, profile=source, reject=None, **request):
        result = subprocess.run([exe, "--db", profile, *(args or ("json",))],
                                input=json.dumps(request), timeout=TIMEOUT, **options)
        if reject:
            check(result.returncode == 1 and result.stderr.strip() == reject and not result.stdout,
                  f"expected {reject} on {request.get('op', args)}")
            return
        result.check_returncode()
        return json.loads(result.stdout)

    def race(*requests):
        # Hold the writer while launching so no tick or edit can finish before its peers start.
        with ExitStack() as stack:
            barrier = stack.enter_context(closing(sqlite3.connect(source)))
            barrier.execute("BEGIN IMMEDIATE")
            children = []
            for req in requests:
                child = stack.enter_context(subprocess.Popen(
                    [exe, "--db", source, "json" if req else "tick"], stdin=subprocess.PIPE, **options))
                stack.callback(child.kill)
                children.append(child)
            for child, req in zip(children, requests):
                if req:
                    child.stdin.write(json.dumps(req))
                child.stdin.close()
            check(all(child.poll() is None for child in children), "competitor exited before release")
            barrier.rollback()
            replies = []
            for child in children:
                child.wait(timeout=TIMEOUT)
                out, err = child.stdout.read(), child.stderr.read().strip()
                if child.returncode == 0:
                    replies.append(json.loads(out))
                else:
                    check(child.returncode == 1 and err == "conflict" and not out,
                          f"unexpected race error {err}")
                    replies.append(None)
            return replies

    def compete(op, rev, field, values):
        results = race(*(dict(key, op=op, rev=rev, **{field: x}) for x in values))
        check(results.count(None) == len(values) - 1, f"{op} winner count")
        idx = next(i for i, result in enumerate(results) if result)
        winner = results[idx]
        check(winner[field] == values[idx] and winner["rev"] == rev + 1, f"{op} response")
        report[op] = {"accepted": 1, "conflicts": results.count(None)}
        return winner

    start = time.monotonic()
    report = dict(platform=platform.platform(), python=platform.python_version(),
                  sqlite_fixture=sqlite3.sqlite_version, cli_sha256=hashlib.sha256(exe.read_bytes()).hexdigest())
    brands = [cli(op="brand", name=name)["id"] for name in NAMES]
    tomorrow = int(time.time()) + 86400
    with closing(sqlite3.connect(source)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        check(db.execute("PRAGMA user_version").fetchone() == (2,), "requires schema v2")
        db.executemany("INSERT INTO posts(brand,id,account,original,body,at,state) VALUES(?,?,?,?,?,?,?)",
                       (fixture(i, brands, tomorrow) for i in range(TOTAL)))
    check(cli("tick") == {"simulated": 0}, "future queue ran early")
    key = dict(brand=brands[0], id="contested")
    cli(op="draft", **key, account="x", body="initial")
    for brand in brands[1:]:
        cli(op="history", brand=brand, id=key["id"], reject="conflict")
        cli(op="edit", brand=brand, id=key["id"], rev=1, body="wrong brand", reject="conflict")
    cli(op="bulk", brand=brands[0], reject="invalid", items=[
        dict(op="draft", brand=brands[i], id=f"rollback{i}", account="x", body="test") for i in (0, 1)])
    report["isolation"] = dict(rejected_reads=6, rejected_edits=6, rejected_mixed_batches=1)
    edit = compete("edit", 1, "body", ["alpha", "beta", "gamma"])
    approved = cli(op="approve", **key, rev=2)
    check(approved["body"] == edit["body"] and approved["rev"] == 3, "lost winning edit")
    base = int(time.time())
    scheduled = compete("schedule", 3, "at", [base + delay for delay in (3, 4, 5)])
    check(scheduled["state"] == "scheduled" and scheduled["body"] == edit["body"], "schedule")
    time.sleep(max(0, scheduled["at"] - time.time() + 0.1))
    ticks = sorted(r["simulated"] for r in race(None, None))
    check(ticks == [0, 1] and cli("tick") == {"simulated": 0}, "duplicate or lost simulation")
    history = cli(op="history", **key)
    events = ["draft", "draft", "approved", "scheduled", "claimed", "simulated"]
    check([(r["rev"], r["event"]) for r in history] == list(enumerate(events, 1)), "revision history")
    report.update(tick_completions=ticks, restart_completions=0, contested_history=events)

    scoped = {}
    for index, (brand, name) in enumerate(zip(brands, NAMES)):
        snap = cli(op="snapshot", brand=brand)
        check(snap["brands"] == [dict(id=brand, name=name)], f"{name} brand scope")
        rows = {p["id"]: p for p in snap["posts"]}
        check(len(rows) == len(snap["posts"]), "duplicate snapshot ID")
        scoped[name] = dict(Counter(p["state"] for p in rows.values()))
        if index == 0:
            check(rows.pop(key["id"]) == dict(scheduled, state="simulated", rev=6), "winning schedule")
        for i in range(index, TOTAL, len(brands)):
            b, post_id, account, _, body, at, state = fixture(i, brands, tomorrow)
            check(rows.pop(post_id) == dict(brand=b, id=post_id, account=account, body=body,
                                            at=at, state=state, rev=1), f"fixture changed at {i}")
        check(not rows, f"unexpected post in {name}")
    report["scoped_snapshots"] = scoped
    counts = dict(brands=len(brands), posts=TOTAL+1, revisions=TOTAL+2, audit=TOTAL+len(brands)+6)
    check(cli("verify") == counts, "profile counts")
    report["load_verify"] = counts

    # Additional synthetic fault rows are kept separate from the load checkpoint.
    now = int(time.time())
    with closing(sqlite3.connect(source)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.executemany("""INSERT INTO posts(brand,id,account,original,body,at,state)
            VALUES(?,?,'x','fault','fault',?,'scheduled')""",
            [(brands[i], label, now-age) for i, (label, age) in
             enumerate((("expired", 180), ("late", 1000), ("active", 10)))])
        db.execute("""UPDATE posts SET state='claimed',rev=2,attempt=id,
                    lease=at+120 WHERE id IN ('expired','active')""")
    check(cli("tick") == cli("tick") == {"simulated": 0}, "replayed fault row")
    with closing(sqlite3.connect(source)) as db:
        states = dict(db.execute("SELECT state,count(*) FROM posts GROUP BY state"))
        check(states == dict(draft=DRAFTS, scheduled=FUTURE, simulated=1, missed=1, uncertain=1, claimed=1),
              "restart states")
        faults = dict(db.execute("SELECT id,state FROM posts WHERE id IN ('expired','late','active')"))
        check(faults == dict(expired="uncertain", late="missed", active="claimed"), "fault handling")
        receipts = db.execute("""SELECT p.id FROM audit a LEFT JOIN posts p
            ON (a.brand,a.id,a.rev,a.attempt)=(p.brand,p.id,p.rev,p.attempt)
            AND p.state='simulated' WHERE a.event='simulated'""").fetchall()
        check(receipts == [(key["id"],)], "receipt mismatch")
        report["matched_receipts"] = len(receipts)
    report["pre_backup_states"] = states
    saved = dict(counts, posts=counts["posts"]+3, revisions=counts["revisions"]+3, audit=counts["audit"]+7)
    recovered = dict(saved, audit=saved["audit"]+FUTURE+1)
    check(cli("backup", backup) == saved, "backup counts")
    check(cli("restore", backup, restored) == recovered, "restore counts")
    cli("restore", backup, restored, reject="destination unavailable or exists")
    check(cli("tick", profile=restored) == {"simulated": 0}, "restore replay")
    for path, expected in ((source, saved), (backup, saved), (restored, recovered)):
        check(cli("verify", profile=path) == expected, "copy verification")
    with closing(sqlite3.connect(source)) as db:
        db.execute("PRAGMA temp_store=MEMORY")
        compare_copies(db, backup, restored)
        states = dict(db.execute("SELECT state,count(*) FROM recovered.posts GROUP BY state"))
        check(states == dict(draft=DRAFTS, missed=1, simulated=1, uncertain=FUTURE+2), "restore states")
    report.update(backup_verify=saved, restored_verify=recovered, restored_states=states,
                  restored_completions=0, restore_fenced=FUTURE+1, overwrite_rejected=True,
                  elapsed_seconds=round(time.monotonic()-start, 3))
    return report


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python -X utf8 tools/reliability.py PATH_TO_POSTRAL_CLI")
    scratch = ROOT / ".postral-work"
    scratch.mkdir(exist_ok=True)
    check(shutil.disk_usage(scratch).free >= 500_000_000, "need 500 MB free for scratch")
    with tempfile.TemporaryDirectory(dir=scratch, prefix="reliability-") as temp:
        result = exercise(Path(sys.argv[1]).resolve(strict=True), Path(temp))
    output = ROOT / "evidence/P20/reliability.json"
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
