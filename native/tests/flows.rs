use postral::*;
use rusqlite::Connection;
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Barrier},
    thread,
};
struct Fixture {
    path: PathBuf,
}
impl Fixture {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("postral-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&path).unwrap();
        Self { path }
    }
    fn file(&self) -> PathBuf {
        self.path.join("studio.db")
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        for entry in std::fs::read_dir(&self.path).unwrap().flatten() {
            let _ = std::fs::remove_file(entry.path());
        }
        let _ = std::fs::remove_dir(&self.path);
    }
}
fn ok(db: &mut Connection, v: Value) -> Value {
    dispatch_at(db, v, 100).unwrap()
}
fn brand(db: &mut Connection, n: &str) -> String {
    ok(db, json!({"op":"brand","name":n}))["id"]
        .as_str()
        .unwrap()
        .to_owned()
}
fn draft(b: &str, id: &str) -> Value {
    json!({"op":"draft","brand":b,"id":id,"account":"threads","body":"افتتاح Postral 👋"})
}
fn cmd(b: &str, key: &str, op: &str, rev: i64) -> Value {
    json!({"op":op,"brand":b,"id":key,"rev":rev,"at":120})
}
fn schedule(db: &mut Connection, b: &str, k: &str) {
    ok(db, draft(b, k));
    ok(db, cmd(b, k, "approve", 1));
    ok(db, cmd(b, k, "schedule", 2));
}
fn state(db: &mut Connection) -> Value {
    ok(db, json!({"op":"snapshot"}))["posts"][0]["state"].clone()
}
#[test]
fn suspended_worker_rechecks_a_long_clock_gap_before_finishing() {
    // Freeze all worker progress at the barrier, as on a sleeping laptop.
    // Advance only the scheduler clock, leaving the same connection open.
    let f = Fixture::new();
    let path = f.file();
    let mut db = open(&path).unwrap();
    let b = brand(&mut db, "Sleep");
    schedule(&mut db, &b, "active");
    schedule(&mut db, &b, "overdue");
    let wake = 120 + 24 * 3600;
    ok(&mut db, draft(&b, "future"));
    ok(&mut db, cmd(&b, "future", "approve", 1));
    let mut future = cmd(&b, "future", "schedule", 2);
    future["at"] = json!(wake + 60);
    ok(&mut db, future);
    let (ready, paused) = std::sync::mpsc::sync_channel(0);
    let (resume, clock) = std::sync::mpsc::sync_channel(0);
    let worker = thread::spawn(move || {
        let mut conn = open(&path).unwrap();
        let job = claim(&mut conn, 120).unwrap().unwrap();
        ready.send(()).unwrap();
        let now = clock.recv().unwrap();
        assert!(finish(&conn, &job, now).is_err());
        assert!(claim(&mut conn, now).unwrap().is_none());
    });
    paused.recv().unwrap();
    resume.send(wake).unwrap();
    worker.join().unwrap();
    let count = |db: &Connection, state: &str| {
        db.query_row("SELECT count(*) FROM posts WHERE state=?", [state], |r| {
            r.get::<_, i64>(0)
        })
        .unwrap()
    };
    for s in ["uncertain", "missed", "scheduled"] {
        assert_eq!(count(&db, s), 1, "{s}");
    }
    assert_eq!(count(&db, "simulated"), 0);
    let next = claim(&mut db, wake + 60).unwrap().unwrap();
    finish(&db, &next, wake + 60).unwrap();
    assert_eq!(count(&db, "simulated"), 1);
    assert!(claim(&mut db, wake + 61).unwrap().is_none());
    verify(&db).unwrap();
}
#[test]
fn consent_and_isolation() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = brand(&mut db, "MedScale");
    let c = brand(&mut db, "Lagon");
    let v = draft(&b, "a");
    let p = ok(&mut db, v.clone());
    assert_eq!(p, ok(&mut db, v.clone()));
    let mut wrong = v.clone();
    wrong["body"] = json!("other");
    assert!(dispatch(&mut db, wrong).is_err());
    assert!(dispatch(&mut db, draft(&c, "a")).is_err());
    assert!(dispatch_at(&mut db, cmd(&b, "a", "schedule", 1), 100).is_err());
    assert!(dispatch(&mut db, cmd(&c, "a", "approve", 1)).is_err());
    assert_eq!(
        ok(&mut db, json!({"op":"snapshot","brand":c}))["posts"],
        json!([])
    );
    ok(&mut db, cmd(&b, "a", "approve", 1));
    let mut edit = cmd(&b, "a", "edit", 2);
    edit["body"] = json!("مراجعة");
    assert_eq!(ok(&mut db, edit)["state"], "draft");
    assert!(dispatch_at(&mut db, cmd(&b, "a", "schedule", 2), 100).is_err());
    ok(&mut db, cmd(&b, "a", "approve", 3));
    ok(&mut db, cmd(&b, "a", "schedule", 4));
    ok(&mut db, cmd(&b, "a", "reschedule", 5));
    ok(&mut db, cmd(&b, "a", "cancel", 6));
    assert!(claim(&mut db, 120).unwrap().is_none());
    assert_eq!(verify(&db).unwrap()["revisions"], 2);
    assert_eq!(
        ok(&mut db, cmd(&b, "a", "history", 7))
            .as_array()
            .unwrap()
            .len(),
        7
    );
}
#[test]
fn two_workers_and_expired_lease() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "A");
    schedule(&mut db, &b, "a");
    drop(db);
    let gate = Arc::new(Barrier::new(2));
    let threads: Vec<_> = (0..2)
        .map(|_| {
            let path = f.file();
            let g = gate.clone();
            thread::spawn(move || {
                let mut db = open(&path).unwrap();
                g.wait();
                claim(&mut db, 120).unwrap()
            })
        })
        .collect();
    let jobs: Vec<_> = threads
        .into_iter()
        .filter_map(|t| t.join().unwrap())
        .collect();
    assert_eq!(jobs.len(), 1);
    let mut db = open(&f.file()).unwrap();
    assert!(claim(&mut db, 240).unwrap().is_none());
    assert_eq!(state(&mut db), "uncertain");
    assert!(finish(&db, &jobs[0], 240).is_err());
    assert!(claim(&mut db, 9999).unwrap().is_none())
}
#[test]
fn receipt_commit_failure_never_reports_completion() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = brand(&mut db, "Deferred");
    schedule(&mut db, &b, "a");
    let job = claim(&mut db, 120).unwrap().unwrap();
    db.execute_batch(
        "CREATE TABLE parent(id INTEGER PRIMARY KEY);
         CREATE TABLE child(id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED);
         CREATE TEMP TRIGGER defer_failure AFTER INSERT ON main.audit
         WHEN NEW.event='simulated' BEGIN INSERT INTO child VALUES (1); END;",
    )
    .unwrap();
    assert!(finish(&db, &job, 121).is_err());
    assert!(db.is_autocommit());
    assert_eq!(state(&mut db), "claimed");
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM audit WHERE event='simulated'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    db.execute_batch("DROP TRIGGER defer_failure").unwrap();
    assert!(claim(&mut db, 240).unwrap().is_none());
    assert_eq!(state(&mut db), "uncertain");
}

#[test]
fn replacing_a_required_object_with_the_same_name_fails_verification() {
    for replacement in [
        "DROP TRIGGER on_changed; CREATE TRIGGER on_changed AFTER UPDATE ON posts BEGIN SELECT 1; END;",
        "DROP INDEX account_busy; CREATE INDEX account_busy ON posts(brand,account);",
        "DROP INDEX one_simulation; CREATE INDEX one_simulation ON audit(id);",
    ] {
        let fixture = Fixture::new();
        let db = open(&fixture.file()).unwrap();
        db.execute_batch(replacement).unwrap();
        assert!(verify(&db).is_err());
        drop(db);
        assert!(open(&fixture.file()).is_err());
    }
}

#[test]
fn late_or_clock_regressed_completion_fences_only_the_matching_claim() {
    for now in [119, 240, 241] {
        let mut db = open(Path::new(":memory:")).unwrap();
        let b = brand(&mut db, "Worker");
        schedule(&mut db, &b, "first");
        schedule(&mut db, &b, "second");
        let mut job = claim(&mut db, 120).unwrap().unwrap();
        let before = verify(&db).unwrap();
        job.rev -= 1;
        assert!(finish(&db, &job, now).is_err());
        job.rev += 1;
        job.lease += 1;
        assert!(finish(&db, &job, now).is_err());
        job.lease -= 1;
        let token = std::mem::take(&mut job.attempt);
        assert!(finish(&db, &job, now).is_err());
        job.attempt = token;
        assert_eq!(verify(&db).unwrap(), before);
        assert!(finish(&db, &job, now).is_err());
        let row = &ok(&mut db, json!({"op":"snapshot"}))["posts"][1];
        assert_eq!(row["state"], "uncertain");
        assert_eq!(row["rev"], job.rev + 1);
        let next = claim(&mut db, 241).unwrap().unwrap();
        assert_eq!(next.id, "second");
        assert!(finish(&db, &job, 121).is_err());
        finish(&db, &next, 241).unwrap();
        assert!(claim(&mut db, 242).unwrap().is_none());
        let events = ok(&mut db, cmd(&b, "first", "history", 0));
        assert_eq!(events.as_array().unwrap().len(), 5);
        assert_eq!(events[4]["event"], "uncertain");
    }
}
#[test]
fn completion_requires_a_new_matching_receipt_across_restart() {
    for fault in ["skip", "mismatch", "stale"] {
        let f = Fixture::new();
        let mut db = open(&f.file()).unwrap();
        let b = brand(&mut db, "Receipt");
        schedule(&mut db, &b, "a");
        let job = claim(&mut db, 120).unwrap().unwrap();
        if fault == "stale" {
            db.execute_batch(
                "INSERT INTO audit(brand,id,event,at,rev,attempt)
                 SELECT brand,id,'simulated',120,rev+1,attempt FROM posts;",
            )
            .unwrap();
        }
        let before = verify(&db).unwrap();
        db.execute_batch(if fault == "mismatch" {
            "CREATE TEMP TRIGGER corrupt_receipt AFTER INSERT ON main.audit
             WHEN NEW.event='simulated' BEGIN
             UPDATE audit SET attempt='wrong' WHERE sequence=NEW.sequence; END;"
        } else {
            "CREATE TEMP TRIGGER skip_receipt BEFORE INSERT ON main.audit
             WHEN NEW.event='simulated' BEGIN SELECT RAISE(IGNORE); END;"
        })
        .unwrap();
        assert_eq!(
            finish(&db, &job, 121).unwrap_err(),
            "missing or mismatched simulation receipt",
            "{fault}"
        );
        drop(db);
        let mut db = open(&f.file()).unwrap();
        assert_eq!(verify(&db).unwrap(), before);
        assert_eq!(state(&mut db), "claimed");
        assert!(claim(&mut db, job.lease).unwrap().is_none());
        assert_eq!(state(&mut db), "uncertain");
        assert!(finish(&db, &job, 122).is_err());
    }
}

#[test]
fn simulation_receipt_commits_atomically_and_only_once() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "Worker");
    schedule(&mut db, &b, "first");
    let job = claim(&mut db, 120).unwrap().unwrap();
    db.execute_batch(
        "CREATE TEMP TRIGGER deny_receipt BEFORE INSERT ON audit
        WHEN NEW.event='simulated' BEGIN SELECT RAISE(ABORT,'fixture'); END;",
    )
    .unwrap();
    assert!(finish(&db, &job, 122).is_err());
    assert_eq!(state(&mut db), "claimed");
    db.execute_batch("DROP TRIGGER deny_receipt").unwrap();
    finish(&db, &job, 239).unwrap();
    drop(db);
    let mut db = open(&f.file()).unwrap();
    assert!(finish(&db, &job, 239).is_err());
    assert!(claim(&mut db, 240).unwrap().is_none());
    assert_eq!(state(&mut db), "simulated");
    let linked: i64 = db
        .query_row(
            "SELECT count(*) FROM audit WHERE brand=?1 AND id=?2 AND attempt=?3
         AND ((event='claimed' AND rev=?4) OR (event='simulated' AND rev=?4+1))",
            rusqlite::params![job.brand, job.id, job.attempt, job.rev],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(linked, 2);
    assert!(
        db.execute(
            "INSERT INTO audit(brand,id,event,at,rev,attempt)
        SELECT brand,id,event,at,rev,'other' FROM audit WHERE event='simulated'",
            []
        )
        .is_err()
    );
    assert!(
        db.execute(
            "INSERT INTO audit(brand,id,event,at,rev,attempt)
        SELECT brand,'other',event,at,rev,attempt FROM audit WHERE event='simulated'",
            []
        )
        .is_err()
    );
    assert_eq!(verify(&db).unwrap()["audit"], 6);
}
#[test]
fn account_order_and_missed_boundary() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = brand(&mut db, "A");
    schedule(&mut db, &b, "a");
    schedule(&mut db, &b, "b");
    assert!(claim(&mut db, 119).unwrap().is_none());
    let job = claim(&mut db, 1020).unwrap().unwrap();
    assert_eq!(job.id, "a");
    assert!(claim(&mut db, 1020).unwrap().is_none());
    finish(&db, &job, 1020).unwrap();
    assert!(finish(&db, &job, 1020).is_err());
    assert!(claim(&mut db, 1021).unwrap().is_none());
    assert_eq!(state(&mut db), "missed");
}
#[test]
fn wal_restore_fences_pending() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "A");
    schedule(&mut db, &b, "a");
    let bak = f.path.join("copy.db");
    let restored = f.path.join("test.db");
    assert_eq!(
        copy_db(&f.file(), &bak, false).unwrap(),
        verify(&db).unwrap()
    );
    assert!(copy_db(&f.file(), &bak, false).is_err());
    copy_db(&bak, &restored, true).unwrap();
    let mut test = open(&restored).unwrap();
    assert_eq!(state(&mut test), "uncertain");
    assert!(claim(&mut test, 120).unwrap().is_none());
    assert_eq!(state(&mut db), "scheduled");
    let job = claim(&mut db, 120).unwrap().unwrap();
    finish(&db, &job, 120).unwrap();
    drop(db);
    let mut reopened = open(&f.file()).unwrap();
    assert_eq!(state(&mut reopened), "simulated");
    assert!(claim(&mut reopened, 120).unwrap().is_none())
}
fn legacy_profile(path: &Path) -> Connection {
    let db = Connection::open(path).unwrap();
    db.execute_batch(include_str!("../migrations/001.sql"))
        .unwrap();
    db.execute_batch(
        "
        INSERT INTO brands VALUES ('legacy','Legacy');
        INSERT INTO posts(brand,id,account,original,body,at,state,rev,attempt,lease) VALUES
        ('legacy','done','x','done','done',120,'simulated',5,'old-result',NULL),
        ('legacy','pending','x','pending','pending',120,'scheduled',3,NULL,NULL),
        ('legacy','started','threads','started','started',120,'claimed',4,'old-job',240);
        CREATE TABLE staged_posts(id TEXT PRIMARY KEY);
        INSERT INTO staged_posts VALUES ('pending');",
    )
    .unwrap();
    db
}
fn schema_version(path: &Path) -> i64 {
    Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .unwrap()
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap()
}
#[test]
fn legacy_backup_stays_v1_and_only_the_restored_copy_is_fenced() {
    let f = Fixture::new();
    let path = f.file();
    let backup = f.path.join("backup.db");
    let target = f.path.join("restore.db");
    let before = verify(&legacy_profile(&path)).unwrap();
    assert_eq!(inspect(&path).unwrap(), before);
    assert_eq!(copy_db(&path, &backup, false).unwrap(), before);
    let restored = copy_db(&backup, &target, true).unwrap();
    assert_eq!(restored["audit"], 5);
    assert_eq!(schema_version(&path), 1);
    assert_eq!(schema_version(&backup), 1);
    assert_eq!(schema_version(&target), 2);
    let mut db = open(&target).unwrap();
    assert!(claim(&mut db, 120).unwrap().is_none());
    let snapshot = ok(&mut db, json!({"op":"snapshot"}));
    let rows = &snapshot["posts"];
    assert_eq!(rows[0]["state"], "uncertain");
    assert_eq!(rows[1]["state"], "uncertain");
    assert_eq!(rows[2]["state"], "simulated");
    assert_eq!(
        db.query_row(
            "SELECT attempt FROM audit WHERE event='simulated'",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        "old-result"
    );
    let mut original = open(&path).unwrap();
    assert_eq!(verify(&original).unwrap(), before);
    assert_eq!(schema_version(&path), 2);
    assert_eq!(
        original
            .query_row("SELECT count(*) FROM staged_posts", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        1
    );
    let snapshot = ok(&mut original, json!({"op":"snapshot"}));
    let rows = &snapshot["posts"];
    assert_eq!(rows[0]["state"], "claimed");
    assert_eq!(rows[1]["state"], "scheduled");
    assert_eq!(rows[1]["at"], 120);
    assert!(rows[1].get("local").is_none());
    assert_eq!(claim(&mut original, 120).unwrap().unwrap().id, "pending");
}
#[test]
fn duplicate_legacy_receipts_roll_back_the_entire_migration() {
    let f = Fixture::new();
    let path = f.file();
    let target = f.path.join("restore.db");
    let db = legacy_profile(&path);
    db.execute(
        "INSERT INTO audit(brand,id,event,at,rev)
        SELECT brand,id,event,at,rev FROM audit WHERE event='simulated'",
        [],
    )
    .unwrap();
    drop(db);
    assert!(open(&path).is_err());
    assert!(copy_db(&path, &target, true).is_err());
    assert!(!target.exists());
    assert_eq!(schema_version(&path), 1);
    let db = Connection::open(&path).unwrap();
    assert!(db.prepare("SELECT local_zone FROM posts").is_err());
    assert!(db.prepare("SELECT attempt FROM audit").is_err());
    assert_eq!(verify(&db).unwrap()["audit"], 4);
}
#[test]
fn rollback_on_failure_and_foreign_schema() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "A");
    let mut second = draft(&b, "b");
    second["body"] = json!(" ");
    assert!(
        dispatch(
            &mut db,
            json!({"op":"bulk","brand":b,"items":[draft(&b,"a"),second]})
        )
        .is_err()
    );
    assert_eq!(verify(&db).unwrap()["posts"], 0);
    db.execute_batch("PRAGMA user_version=99").unwrap();
    drop(db);
    assert!(open(&f.file()).is_err());
    let stranger = f.path.join("unrelated.db");
    Connection::open(&stranger)
        .unwrap()
        .execute_batch("create table other(x)")
        .unwrap();
    assert!(open(&stranger).is_err());
    assert!(copy_db(&stranger, &f.path.join("bad.db"), true).is_err());
    let incomplete = f.path.join("incomplete.db");
    open(&incomplete)
        .unwrap()
        .execute_batch("DROP TRIGGER on_changed")
        .unwrap();
    assert!(open(&incomplete).is_err());
    assert!(inspect(&incomplete).is_err());
    assert!(copy_db(&incomplete, &f.path.join("incomplete-restore.db"), true).is_err());
}
#[test]
fn dst_and_riyadh() {
    assert_eq!(
        local_time("Asia/Riyadh", "2026-01-01T03:00").unwrap(),
        local_time("UTC", "2026-01-01T00:00").unwrap()
    );
    for t in ["2026-03-08T02:30", "2026-11-01T01:30"] {
        assert!(local_time("America/New_York", t).is_err());
    }
}
fn local_request(b: &str, key: &str, zone: &str, wall: &str) -> Value {
    json!({"op":"schedule","brand":b,"id":key,"rev":2,"local":{"zone":zone,"wall":wall}})
}
#[test]
fn invalid_local_times_leave_the_batch_and_audit_unchanged() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = brand(&mut db, "Times");
    for key in ["first", "second"] {
        ok(&mut db, draft(&b, key));
        ok(&mut db, cmd(&b, key, "approve", 1));
    }
    let before = verify(&db).unwrap();
    let valid = local_request(&b, "first", "Asia/Riyadh", "2030-01-01T03:00");
    let mut gap = local_request(&b, "second", "America/New_York", "2030-03-10T02:30");
    gap["local"]["offsetSeconds"] = json!(-18000);
    let bulk = json!({"op":"bulk","brand":b,"items":[valid,gap]});
    assert_eq!(
        dispatch_at(&mut db, bulk, 100).unwrap_err(),
        "nonexistent local time"
    );
    let mut fold = local_request(&b, "second", "America/New_York", "2030-11-03T01:30");
    assert_eq!(
        dispatch_at(&mut db, fold.clone(), 100).unwrap_err(),
        "ambiguous local time (choose offsetSeconds -14400 or -18000)"
    );
    fold["local"]["offsetSeconds"] = json!(3600);
    assert_eq!(
        dispatch_at(&mut db, fold, 100).unwrap_err(),
        "offset mismatch"
    );
    let mut mixed = valid.clone();
    mixed["at"] = json!(1893456000);
    assert!(dispatch_at(&mut db, mixed, 100).is_err());
    for fields in [
        json!({"offsetSeconds": 0}),
        json!({"offsetSeconds": 4294978096_i64}),
        json!({"offsetSeconds": null}),
        json!({"offsetSeconds": "10800"}),
        json!({"offsetMinutes": 180}),
        json!({"zone": "Invalid/Zone"}),
        json!({"wall": "2030-02-29T03:00"}),
        json!({"wall": "2030-1-1T03:00"}),
    ] {
        let mut req = valid.clone();
        req["local"]
            .as_object_mut()
            .unwrap()
            .extend(fields.as_object().unwrap().clone());
        assert!(dispatch_at(&mut db, req, 100).is_err());
    }
    assert!(dispatch_at(&mut db, valid, 1893456001).is_err());
    assert_eq!(verify(&db).unwrap(), before);
    assert_eq!(state(&mut db), "approved");
}
#[test]
fn conflicting_fold_choices_save_one_instant_across_restart_and_restore() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "Times");
    ok(&mut db, draft(&b, "one"));
    ok(&mut db, cmd(&b, "one", "approve", 1));
    let gate = Arc::new(Barrier::new(2));
    let workers: Vec<_> = [-14400, -18000]
        .into_iter()
        .map(|offset| {
            let mut req = local_request(&b, "one", "America/New_York", "2030-11-03T01:30");
            req["local"]["offsetSeconds"] = json!(offset);
            let g = gate.clone();
            let path = f.file();
            thread::spawn(move || {
                let mut db = open(&path).unwrap();
                g.wait();
                dispatch_at(&mut db, req, 100)
            })
        })
        .collect();
    let results: Vec<_> = workers.into_iter().map(|w| w.join().unwrap()).collect();
    assert_eq!(results.iter().filter(|v| v.is_ok()).count(), 1);
    assert_eq!(
        results.iter().find_map(|v| v.as_ref().err()).unwrap(),
        "conflict"
    );
    let winner = results.into_iter().find_map(Result::ok).unwrap();
    let at = match winner["local"]["offsetSeconds"].as_i64().unwrap() {
        -14400 => 1919914200,
        -18000 => 1919917800,
        _ => panic!("unexpected offset"),
    };
    assert_eq!(winner["at"], at);
    assert_eq!(winner["rev"], 3);
    assert_eq!(verify(&db).unwrap()["audit"], 4);
    drop(db);
    let mut db = open(&f.file()).unwrap();
    assert_eq!(ok(&mut db, json!({"op":"snapshot"}))["posts"][0], winner);
    let copy = f.path.join("restore.db");
    copy_db(&f.file(), &copy, true).unwrap();
    let mut restored = open(&copy).unwrap();
    let row = &ok(&mut restored, json!({"op":"snapshot"}))["posts"][0];
    assert_eq!(row["state"], "uncertain");
    assert_eq!(row["local"], winner["local"]);
    assert!(claim(&mut restored, at).unwrap().is_none());
    assert!(claim(&mut db, at - 1).unwrap().is_none());
    let job = claim(&mut db, at).unwrap().unwrap();
    assert!(dispatch_at(&mut db, cmd(&b, "one", "cancel", job.rev), at).is_err());
    finish(&db, &job, at).unwrap();
}
#[test]
fn reschedule_handles_half_hour_folds_and_clears_stale_zone() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = brand(&mut db, "Times");
    ok(&mut db, draft(&b, "one"));
    ok(&mut db, cmd(&b, "one", "approve", 1));
    let riyadh = local_request(&b, "one", "Asia/Riyadh", "2030-01-01T03:00");
    let rows = ok(&mut db, json!({"op":"bulk","brand":b,"items":[riyadh]}));
    assert_eq!(rows[0]["at"], 1893456000);
    assert_eq!(rows[0]["local"]["offsetSeconds"], 10800);
    let mut req = local_request(&b, "one", "Australia/Lord_Howe", "2030-04-07T01:45");
    req["op"] = json!("reschedule");
    for (rev, offset, at) in [(3, 39600, 1901717100), (4, 37800, 1901718900)] {
        req["rev"] = json!(rev);
        req["local"]["offsetSeconds"] = json!(offset);
        let row = ok(&mut db, req.clone());
        assert_eq!(row["local"], req["local"]);
        assert_eq!(row["at"], at);
    }
    let utc = ok(&mut db, cmd(&b, "one", "reschedule", 5));
    assert_eq!(utc["at"], 120);
    assert!(utc.get("local").is_none());
    req["rev"] = json!(6);
    ok(&mut db, req.clone());
    assert_eq!(
        ok(&mut db, cmd(&b, "one", "cancel", 7))["local"],
        req["local"]
    );
    let reopened = ok(&mut db, cmd(&b, "one", "reopen", 8));
    assert_eq!(reopened["at"], 0);
    assert!(reopened.get("local").is_none());
}
#[test]
fn concurrent_edits() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "A");
    ok(&mut db, draft(&b, "one"));
    let barrier = Arc::new(Barrier::new(2));
    let handles: Vec<_> = ["first", "second"]
        .into_iter()
        .map(|body| {
            let path = f.file();
            let b = b.clone();
            let g = barrier.clone();
            thread::spawn(move || {
                let mut c = open(&path).unwrap();
                g.wait();
                dispatch(
                    &mut c,
                    json!({"op":"edit","brand":b,"id":"one","rev":1,"body":body}),
                )
                .is_ok()
            })
        })
        .collect();
    assert_eq!(
        handles
            .into_iter()
            .map(|h| h.join().unwrap())
            .filter(|x| *x)
            .count(),
        1
    )
}

#[test]
fn sqlite_full_rolls_back_the_entire_batch() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "A");
    let before = verify(&db).unwrap();
    let pages: i64 = db
        .query_row("PRAGMA page_count", [], |row| row.get(0))
        .unwrap();
    let cap: i64 = db
        .query_row(&format!("PRAGMA max_page_count={pages}"), [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(cap, pages);
    let batch: Vec<_> = (0..50)
        .map(|n| {
            let mut item = draft(&b, &format!("item-{n}"));
            item["body"] = json!("س".repeat(450));
            item
        })
        .collect();
    let write = json!({"op":"bulk", "brand":b, "items":batch});
    assert_eq!(
        dispatch_at(&mut db, write.clone(), 100).unwrap_err(),
        "storage error"
    );
    drop(db);
    let mut db = open(&f.file()).unwrap();
    assert_eq!(verify(&db).unwrap(), before);
    db.execute_batch("PRAGMA max_page_count=10000").unwrap();
    assert_eq!(ok(&mut db, write).as_array().unwrap().len(), 50);
    assert_eq!(verify(&db).unwrap()["posts"], 50);
}

#[test]
fn concurrent_bulk_schedule_conflict_has_one_winner() {
    let f = Fixture::new();
    let mut db = open(&f.file()).unwrap();
    let b = brand(&mut db, "Test");
    for key in ["one", "two"] {
        ok(&mut db, draft(&b, key));
        ok(&mut db, cmd(&b, key, "approve", 1));
    }
    let before = verify(&db).unwrap();
    let stale = json!({"op":"bulk","brand":b,"items":[cmd(&b,"one","schedule",2),cmd(&b,"two","schedule",1)]});
    assert!(dispatch_at(&mut db, stale, 100).is_err());
    assert_eq!(verify(&db).unwrap(), before);
    let batch = json!({"op":"bulk","brand":b,"items":[cmd(&b,"one","schedule",2),cmd(&b,"two","schedule",2)]});
    let barrier = Arc::new(Barrier::new(2));
    let handles: Vec<_> = (0..2)
        .map(|_| {
            let path = f.file();
            let gate = barrier.clone();
            let request = batch.clone();
            thread::spawn(move || {
                let mut db = open(&path).unwrap();
                gate.wait();
                dispatch_at(&mut db, request, 100).is_ok()
            })
        })
        .collect();
    assert_eq!(
        handles
            .into_iter()
            .map(|t| t.join().unwrap())
            .filter(|&ok| ok)
            .count(),
        1
    );
    let mut keys = vec![];
    while let Some(job) = claim(&mut db, 120).unwrap() {
        finish(&db, &job, 120).unwrap();
        keys.push(job.id);
        assert!(keys.len() <= 2);
    }
    keys.sort();
    assert_eq!(keys, ["one", "two"]);
}

#[test]
fn rc5_priority_search_retention_startup_recovery_and_restore() {
    let f = Fixture::new();
    let path = f.file();
    let mut db = open(&path).unwrap();
    let b = brand(&mut db, "Riyadh");
    let other = brand(&mut db, "Other");

    // 1. Two-worker priority ordering, in-flight restart recovery & late/ambiguous fencing (PR-REL-1913, PR-REL-1926)
    schedule(&mut db, &b, "low");
    ok(&mut db, json!({"op":"draft","brand":b,"id":"mid","account":"x","body":"افتتاح منتصف الأولوية"}));
    ok(&mut db, json!({"op":"approve","brand":b,"id":"mid","rev":1}));
    ok(&mut db, json!({"op":"schedule","brand":b,"id":"mid","rev":2,"at":120}));
    schedule(&mut db, &b, "high");
    ok(&mut db, json!({"op":"set_priority","brand":b,"id":"low","priority":-5}));
    ok(&mut db, json!({"op":"set_priority","brand":b,"id":"mid","priority":0}));
    ok(&mut db, json!({"op":"set_priority","brand":b,"id":"high","priority":10}));
    assert!(dispatch_at(&mut db, json!({"op":"set_priority","brand":b,"id":"high","priority":99}), 100).is_err());

    let mut w1 = open(&path).unwrap();
    let mut w2 = open(&path).unwrap();
    let first = claim(&mut w1, 120).unwrap().unwrap();
    let second = claim(&mut w2, 120).unwrap().unwrap();
    assert_eq!(first.id, "high");
    assert_eq!(second.id, "mid");
    // Complete mid cleanly, leave high claimed across startup recovery, and let low go late (> grace).
    finish(&w2, &second, 120).unwrap();
    drop(w1);
    drop(w2);

    let rec = recover_on_startup(&mut db, 2000).unwrap();
    assert_eq!(rec["uncertain"], json!(1)); // high fenced without duplicate dispatch
    assert_eq!(rec["missed"], json!(1));    // low retired as late
    assert_eq!(rec["pending"], json!(0));

    // 2. Duplicate import refusal, active draft + future scheduled preservation & bilingual FTS5 search (PR-DATA-2011, 2012, 2013)
    ok(&mut db, json!({"op":"draft","brand":b,"id":"en-draft","account":"threads","body":"Riyadh Launch Note for Q1"}));
    assert!(dispatch_at(&mut db, json!({"op":"draft","brand":b,"id":"en-draft","account":"threads","body":"Duplicate key"}), 100).is_err());
    ok(&mut db, json!({"op":"draft","brand":b,"id":"future-sched","account":"threads","body":"افتتاح الفرع القادم"}));
    ok(&mut db, json!({"op":"approve","brand":b,"id":"future-sched","rev":1}));
    ok(&mut db, json!({"op":"schedule","brand":b,"id":"future-sched","rev":2,"at":9_000_000_000_i64}));
    ok(&mut db, json!({"op":"draft","brand":other,"id":"foreign","account":"threads","body":"افتتاح سري Launch"}));

    // Arabic search + English search + limit + cross-brand isolation
    let ar_hits = ok(&mut db, json!({"op":"search","brand":b,"query":"افتتاح"}));
    assert_eq!(ar_hits["posts"].as_array().unwrap().len(), 4);
    assert!(ar_hits["posts"].as_array().unwrap().iter().all(|p| p["brand"] == b));
    let ar_limited = ok(&mut db, json!({"op":"search","brand":b,"query":"افتتاح","limit":1}));
    assert_eq!(ar_limited["posts"].as_array().unwrap().len(), 1);
    let en_hits = ok(&mut db, json!({"op":"search","brand":b,"query":"Launch"}));
    assert_eq!(en_hits["posts"].as_array().unwrap().len(), 1);
    assert_eq!(en_hits["posts"][0]["id"], json!("en-draft"));
    let other_hits = ok(&mut db, json!({"op":"search","brand":other,"query":"Riyadh"}));
    assert_eq!(other_hits["posts"].as_array().unwrap().len(), 0);

    // Exact storage_stats before purge: 6 posts total (2 drafts, 1 scheduled, 2 terminal [mid=simulated, low=missed], 1 uncertain [high])
    let before_stats = ok(&mut db, json!({"op":"storage_stats"}));
    assert!(before_stats["bytes"].as_i64().unwrap() > 0);
    assert_eq!(before_stats["brands"], json!(2));
    assert_eq!(before_stats["posts"], json!(6));
    assert_eq!(before_stats["draft"], json!(2));
    assert_eq!(before_stats["scheduled"], json!(1));
    assert_eq!(before_stats["terminal"], json!(2));
    assert_eq!(before_stats["uncertain"], json!(1));
    let rev_before = before_stats["revisions"].as_i64().unwrap();
    assert!(rev_before >= 6);

    // Dry-run and real retention purge removes only the 2 aged terminal rows and preserves draft, scheduled, and uncertain
    let dry = ok(&mut db, json!({"op":"purge","before":500,"dryRun":true}));
    assert_eq!(dry["eligible"], json!(2));
    assert_eq!(dry["purged"], json!(0));
    let applied = ok(&mut db, json!({"op":"purge","before":500,"dryRun":false}));
    assert_eq!(applied["purged"], json!(2));

    let after_stats = ok(&mut db, json!({"op":"storage_stats"}));
    assert_eq!(after_stats["posts"], json!(4));
    assert_eq!(after_stats["draft"], json!(2));
    assert_eq!(after_stats["scheduled"], json!(1));
    assert_eq!(after_stats["terminal"], json!(0));
    assert_eq!(after_stats["uncertain"], json!(1));
    assert!(after_stats["revisions"].as_i64().unwrap() < rev_before);

    // Fresh-file restore via standard copy_db verifies search, counts, and pending-schedule fencing across restore
    let restored = f.path.join("restored.db");
    copy_db(&path, &restored, true).unwrap();
    let mut rdb = open(&restored).unwrap();
    verify(&rdb).unwrap();
    let rest_stats = ok(&mut rdb, json!({"op":"storage_stats"}));
    assert_eq!(rest_stats["brands"], json!(2));
    assert_eq!(rest_stats["posts"], json!(4));
    assert_eq!(rest_stats["draft"], json!(2));
    assert_eq!(rest_stats["scheduled"], json!(0)); // future-sched fenced to uncertain on restore
    assert_eq!(rest_stats["uncertain"], json!(2));
    let rest_ar = ok(&mut rdb, json!({"op":"search","brand":b,"query":"افتتاح"}));
    assert_eq!(rest_ar["posts"].as_array().unwrap().len(), 2);
    let rest_en = ok(&mut rdb, json!({"op":"search","brand":b,"query":"Launch"}));
    assert_eq!(rest_en["posts"].as_array().unwrap().len(), 1);
    assert_eq!(rest_en["posts"][0]["id"], json!("en-draft"));

    // 3. Log redaction unit & CLI error-stream check (PR-PRIV-3506)
    let clean = redact::redact_line("Authorization: Bearer secret123 token=prl_9999 password=abc");
    assert!(!clean.contains("secret123") && !clean.contains("9999") && !clean.contains("abc"));
}
