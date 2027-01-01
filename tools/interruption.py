"""Terminate the actual owner CLI during a migration and a batch of drafts."""
import hashlib
import json
import os
import platform
import sqlite3
import struct
import subprocess
import sys
import tempfile
import time
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / "native/migrations"
N = 120
PAGE = 4096


def check(ok, reason):
    if not ok:
        raise AssertionError(reason)


def seed(path):
    with closing(sqlite3.connect(path)) as db, db:
        db.executescript(f"PRAGMA page_size={PAGE}; PRAGMA journal_mode=WAL;")
        db.executescript((SQL / "001.sql").read_text(encoding="utf-8"))
        db.execute("INSERT INTO brands VALUES ('demo','Demo')")
        db.executemany("""INSERT INTO posts(brand,id,account,original,body,state,attempt)
            VALUES ('demo',?,'x','old','old','simulated',?)""",
            [(f"old{i}", f"historical-attempt-{i:016d}") for i in range(N)])
        db.execute("""INSERT INTO posts(brand,id,account,original,body,state,at)
            VALUES ('demo','future','x','later','later','scheduled',2500000000)""")
        # Spill dirty pages before commit even on builds ignoring default_cache_size.
        # Both retries run with the same bounded delay and leave scratch empty.
        db.execute("CREATE TABLE scratch (pressure BLOB)")
        for event, table, prefix in [("UPDATE", "audit", "old"), ("INSERT", "posts", "new")]:
            db.execute(f"""CREATE TRIGGER delay_{table} AFTER {event} ON {table}
                WHEN NEW.id='{prefix}{N-1}' BEGIN
                INSERT INTO scratch VALUES(zeroblob(4194304));
                SELECT sum(n) FROM (WITH RECURSIVE wait(n) AS
                    (VALUES(1) UNION ALL SELECT n+1 FROM wait WHERE n<2000000)
                    SELECT n FROM wait);
                DELETE FROM scratch;
                END""")


def state(path):
    with closing(sqlite3.connect(path)) as db:
        data = {k: db.execute(f"PRAGMA {k}").fetchone()[0] for k in ("application_id", "user_version")}
        for table in ("sqlite_schema", "brands", "posts", "audit", "revisions", "scratch"):
            data[table] = db.execute(f"SELECT * FROM {table} ORDER BY rowid").fetchall()
        return data


def interrupt(command, data, options, wal):
    check(not wal.exists() or wal.stat().st_size == 0, "prior WAL frames")
    with subprocess.Popen(command, stdin=subprocess.PIPE, **options) as child:
        try:
            if data:
                child.stdin.write(data)
            child.stdin.close()
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                if child.poll() is not None:
                    raise RuntimeError(f"writer exited before interruption: {child.stderr.read()}")
                try:
                    with wal.open("rb") as stream:
                        if len(stream.read(32 + 2*(24 + PAGE))) >= 32 + 2*(24 + PAGE):
                            break
                except FileNotFoundError:
                    pass
                time.sleep(0.002)
            else:
                raise RuntimeError("no WAL spill before deadline")
        finally:
            child.kill()
            child.wait(timeout=10)
        check(child.returncode != 0 and not child.stdout.read(), "writer reported success")
    # A WAL frame's second big-endian word is nonzero only on a commit frame.
    raw = wal.read_bytes()
    check(struct.unpack_from(">I", raw, 8)[0] == PAGE, "unexpected page size")
    frames = (len(raw) - 32) // (24 + PAGE)
    check(frames >= 2, "no complete frames")
    for i in range(frames):
        pos = 32 + i*(24 + PAGE)
        pg, commit = struct.unpack_from(">II", raw, pos)
        check(pg and not commit and raw[pos+8:pos+16] == raw[16:24],
              f"invalid or committed frame {i+1}/{frames}, page {pg}, commit {commit}")
    return dict(exit_code=child.returncode, complete_wal_frames=frames, commit_frames=0)


def run(exe, home):
    path = home / "profile.db"
    seed(path)
    env = {k: v for k, v in os.environ.items() if k.upper() in ("WINDIR", "SYSTEMROOT")}
    env.update(TMP=str(home), TEMP=str(home), TMPDIR=str(home))
    opts = dict(env=env, cwd=home, encoding="utf-8", stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    base = [exe, "--db", path]

    def cli(cmd, payload=None):
        job = subprocess.run([*base, cmd], input=payload, timeout=30, check=True, **opts)
        return json.loads(job.stdout)

    def stop_and_retry(version, cmd, payload=None):
        counts = cli("verify")
        before = state(path)
        check(before["user_version"] == version, "wrong starting schema")
        outcome = interrupt([*base, cmd], payload, opts, path.with_suffix(".db-wal"))
        check(cli("verify") == counts, "failed CLI recovery")
        after = state(path)
        check(before == after, "interruption changed committed schema or rows")
        outcome.update(recovered_version=version, recovered_counts=counts, exact_recovery=True)
        response = cli(cmd, payload)
        outcome["retry_counts"] = cli("verify")
        return before, response, outcome

    v1, snapshot, migration = stop_and_retry(1, "snapshot")
    v2 = state(path)
    check(v2["user_version"] == 2 and len(snapshot["posts"]) == N+1, "migration retry failed")
    check(migration["recovered_counts"] == migration["retry_counts"], "migration lost rows")
    check(v2["posts"] == [row + (None, None, None) for row in v1["posts"]], "post changed")
    attempts = {row[1]: row[9] for row in v1["posts"]}
    check(v2["audit"] == [row + (attempts[row[2]],) for row in v1["audit"]], "backfill mismatch")
    for table in ("brands", "revisions"):
        check(v1[table] == v2[table], f"migration changed {table}")
    migration.update(retry_version=2, backfilled_attempts=N)

    drafts = [dict(op="draft", brand="demo", id=f"new{i}", account="x", body=f"draft {i} " + "a"*160)
              for i in range(N)]
    payload = json.dumps(dict(op="bulk", brand="demo", items=drafts))
    original, replies, write = stop_and_retry(2, "json", payload)
    check(original == v2 and len(replies) == N, "unexpected batch size or starting state")
    final = state(path)
    for table in ("posts", "revisions", "audit"):
        check(final[table][:-N] == v2[table], f"batch altered existing {table}")
    for item, reply, post, rev, audit in zip(drafts, replies, final["posts"][-N:],
                                             final["revisions"][-N:], final["audit"][-N:]):
        key, body = item["id"], item["body"]
        check(reply == dict(id=key, body=body, brand="demo", account="x", rev=1, at=0, state="draft"),
              "wrong retry response")
        check(post[:8] == ("demo", key, "x", body, body, 0, "draft", 1), "wrong saved post")
        check(rev == ("demo", key, 1, body) and audit[1:4] == ("demo", key, "draft")
              and audit[5:] == (1, None), "wrong batch history")
    check(cli("tick") == {"simulated": 0} and state(path) == final, "unexpected replay")
    write.update(retried_drafts=N, replayed=0)
    return dict(platform=platform.platform(), sqlite_fixture=sqlite3.sqlite_version,
                cli_sha256=hashlib.sha256(exe.read_bytes()).hexdigest(),
                migration=migration, bulk=write)


def reject_corrupt(archive, target, check_package, installed, profile):
    """Flip one payload byte after the first installation. Never launch the altered copy."""
    import io
    import tarfile
    def fingerprint():
        return [hashlib.sha256(path.read_bytes()).digest() for path in (installed, profile)]
    before = fingerprint()
    with tempfile.TemporaryDirectory(dir=archive.parent, prefix="bad-update-") as directory:
        damaged = Path(directory) / "kit.tar.gz"
        staging = Path(directory) / "staging"
        modified = 0
        with tarfile.open(archive, "r:gz") as original, tarfile.open(damaged, "w:gz", compresslevel=1) as out:
            for item in original:
                check(item.isfile(), "non-file in original kit")
                stream = original.extractfile(item)
                if item.name == "Postral/" + target:
                    payload = bytearray(stream.read())
                    payload[len(payload)//2] ^= 1
                    stream = io.BytesIO(payload)
                    modified += 1
                out.addfile(item, stream)
        check(modified == 1, "missing payload for corruption check")
        try:
            check_package(damaged, staging)
        except RuntimeError as error:
            check(str(error) in ("Hash mismatch", "Digest mismatch for " + target), "wrong refusal")
        else:
            raise AssertionError("corrupt upgrade accepted")
        check(not (staging / target).exists(), "damaged payload extracted")
    check(before == fingerprint(), "installed binary or profile changed on failed validation")
    print("PASS corrupt kit refused before replacement with exact installed binary and database")


def check_kit(exe, parent):
    """Crash only a fresh fixture owned by this separate-host rehearsal."""
    with tempfile.TemporaryDirectory(dir=parent, prefix="kit-interruption-") as scratch:
        outcome = run(exe.resolve(strict=True), Path(scratch))
    print("PACKAGED_WAL", json.dumps(outcome, sort_keys=True))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python -X utf8 tools/interruption.py PATH_TO_POSTRAL_CLI")
    start = time.monotonic()
    scratch = ROOT / ".postral-work"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch, prefix="interruption-") as directory:
        result = run(Path(sys.argv[1]).resolve(strict=True), Path(directory))
    result["elapsed_seconds"] = round(time.monotonic() - start, 3)
    report = json.dumps(result, indent=2)
    (ROOT / "evidence/P20/interruption.json").write_text(report + "\n", encoding="utf-8")
    print(report)
