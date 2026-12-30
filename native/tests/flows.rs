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
