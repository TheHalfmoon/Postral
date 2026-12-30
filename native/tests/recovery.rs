use postral::*;
use serde_json::json;
use std::{
    fs,
    path::Path,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
fn tmp() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&dir).unwrap();
    dir
}
fn drop_tmp(dir: &Path) {
    for x in fs::read_dir(dir).unwrap() {
        let _ = fs::remove_file(x.unwrap().path());
    }
    fs::remove_dir(dir).unwrap()
}
#[test]
fn truncated_is_not_a_new_profile() {
    let d = tmp();
    let f = d.join("truncated.db");
    let other = d.join("no-copy.db");
    fs::write(&f, []).unwrap();
    for cmd in ["verify", "backup", "worker", "mcp", "snapshot"] {
        let out = Command::new(env!("CARGO_BIN_EXE_postral"))
            .arg("--db")
            .arg(&f)
            .arg(cmd)
            .arg(&other)
            .output()
            .unwrap();
        assert!(!out.status.success());
        assert_eq!(fs::metadata(&f).unwrap().len(), 0);
        assert!(!other.exists());
    }
    drop_tmp(&d)
}
#[test]
fn counter_edges() {
    let mut db = open(Path::new(":memory:")).unwrap();
    let b = dispatch(&mut db, json!({"op":"brand","name":"test"})).unwrap();
    for (s, count) in [("م", 280), ("👋🏽", 140), ("a", 280), ("e\u{301}", 280)] {
        for n in [count, count + 1] {
            let out = dispatch(
                &mut db,
                json!({"op":"draft","brand":b["id"],"id":uuid::Uuid::new_v4().to_string(),"account":"x","body":s.repeat(n)}),
            );
            assert_eq!(out.is_ok(), n == count)
        }
    }
    let dotted = format!("{} https://example.com.", "x".repeat(256));
    assert!(
        dispatch(
            &mut db,
            json!({"op":"draft","brand":b["id"],"id":"dotted","account":"x","body":dotted})
        )
        .is_err()
    );
    let url = format!("{} https://example.com/this_is_a_long_url", "x".repeat(256));
    assert!(
        dispatch(
            &mut db,
            json!({"op":"draft","brand":b["id"],"id":"url","account":"x","body":url})
        )
        .is_ok()
    );
}
#[test]
fn subprocess_stops_after_claim() {
    if let Ok(d) = std::env::var("POSTRAL_TEST_CLAIM_DIR") {
        let d = Path::new(&d);
        let mut db = open(&d.join("test.db")).unwrap();
        assert!(claim(&mut db, 100).unwrap().is_some());
        fs::write(d.join("claimed"), "1").unwrap();
        thread::sleep(Duration::from_secs(90));
        panic!("process should have been stopped")
    }
    let d = tmp();
    let path = d.join("test.db");
    let mut db = open(&path).unwrap();
    let b = dispatch(&mut db, json!({"op":"brand","name":"test"})).unwrap();
    for (op, rev) in [("draft", 0), ("approve", 1), ("schedule", 2)] {
        dispatch_at(&mut db,json!({"op":op,"rev":rev,"at":100,"id":"test","brand":b["id"],"account":"x","body":"recovery"}),10).unwrap();
    }
    drop(db);
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "subprocess_stops_after_claim"])
        .env("POSTRAL_TEST_CLAIM_DIR", &d)
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    let start = Instant::now();
    while !d.join("claimed").exists() && start.elapsed() < Duration::from_secs(30) {
        thread::sleep(Duration::from_millis(25));
    }
    child.kill().unwrap();
    child.wait().unwrap();
    assert!(d.join("claimed").exists());
    let mut db = open(&path).unwrap();
    assert!(claim(&mut db, 220).unwrap().is_none());
    assert_eq!(
        dispatch(&mut db, json!({"op":"snapshot"})).unwrap()["posts"][0]["state"],
        "uncertain"
    );
    drop(db);
    drop_tmp(&d)
}
