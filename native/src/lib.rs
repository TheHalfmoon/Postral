#![forbid(unsafe_code)]
pub mod agents;
pub mod media;
use chrono::{TimeZone, Utc};
use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{fs::OpenOptions, path::Path, time::Duration};
use uuid::Uuid;
type R<T> = Result<T, String>;
const APP: i64 = 1347638354;
const SCHEMA: &str = include_str!("../migrations/001.sql");
fn err(e: rusqlite::Error) -> String {
    match e {
        rusqlite::Error::SqliteFailure(ref f, _)
            if f.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            "conflict"
        }
        rusqlite::Error::SqliteFailure(ref f, _)
            if matches!(
                f.code,
                rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked
            ) =>
        {
            "busy"
        }
        _ => "storage error",
    }
    .into()
}
pub fn open(path: &Path) -> R<Connection> {
    let new_profile = path == Path::new(":memory:")
        || !path.try_exists().map_err(|_| "cannot inspect profile")?;
    let mut db = if new_profile {
        Connection::open(path)
    } else {
        Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)
    }
    .map_err(err)?;
    db.busy_timeout(Duration::from_secs(5)).map_err(err)?;
    db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;")
        .map_err(err)?;
    let t = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let (app, v) = version(&t)?;
    if new_profile
        && app == 0
        && v == 0
        && t.query_row("SELECT count(*) FROM sqlite_schema", [], |r| {
            r.get::<_, i64>(0)
        })
        .map_err(err)?
            == 0
    {
        t.execute_batch(SCHEMA).map_err(err)?;
    } else if (app, v) != (APP, 1) {
        return Err("unsupported database".into());
    }
    t.commit().map_err(err)?;
    db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;")
        .map_err(err)?;
    Ok(db)
}
pub fn inspect(path: &Path) -> R<Value> {
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    db.execute_batch("PRAGMA trusted_schema=OFF; BEGIN;")
        .map_err(err)?;
    verify(&db)
}
fn version(db: &Connection) -> R<(i64, i64)> {
    Ok((
        db.query_row("pragma application_id", [], |r| r.get(0))
            .map_err(err)?,
        db.query_row("pragma user_version", [], |r| r.get(0))
            .map_err(err)?,
    ))
}
pub fn verify(db: &Connection) -> R<Value> {
    if version(db)? != (APP, 1)
        || db
            .query_row("pragma integrity_check", [], |r| r.get::<_, String>(0))
            .map_err(err)?
            != "ok"
        || db
            .query_row("select count(*) from pragma_foreign_key_check", [], |r| {
                r.get::<_, i64>(0)
            })
            .map_err(err)?
            != 0
    {
        return Err("invalid database".into());
    }
    let mut counts = json!({});
    for table in ["brands", "posts", "revisions", "audit"] {
        counts[table] = json!(
            db.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r
                .get::<_, i64>(0))
                .map_err(err)?
        );
    }
    Ok(counts)
}
// Online snapshot to a new name only. Restore is always into a fresh, fenced profile.
pub fn copy_db(from: &Path, to: &Path, restore: bool) -> R<Value> {
    copy_staged(from, to, restore, || {})
}
fn copy_staged(from: &Path, to: &Path, restore: bool, after_copy: impl FnOnce()) -> R<Value> {
    if to.file_name().is_none() || to.try_exists().map_err(|_| "cannot inspect destination")? {
        return Err("destination unavailable or exists".into());
    }
    // Stage on the destination volume. No caller can open a partially restored profile at 'to'.
    let staged = to.with_file_name(format!(".postral-{}.tmp", Uuid::new_v4()));
    let src = Connection::open_with_flags(from, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    src.execute_batch("pragma trusted_schema=OFF; BEGIN;")
        .map_err(err)?;
    let counts = verify(&src)?;
    let mut file = OpenOptions::new();
    file.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        file.mode(0o600);
    }
    drop(
        file.open(&staged)
            .map_err(|_| "destination unavailable or exists")?,
    );
    let result = (|| {
        let mut dst = Connection::open(&staged).map_err(err)?;
        dst.execute_batch(
            "PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;",
        )
        .map_err(err)?;
        rusqlite::backup::Backup::new(&src, &mut dst)
            .map_err(err)?
            .run_to_completion(128, Duration::from_millis(2), None)
            .map_err(err)?;
        after_copy();
        let journal: String = dst
            .query_row("PRAGMA journal_mode=DELETE", [], |r| r.get(0))
            .map_err(err)?;
        if journal != "delete" || verify(&dst)? != counts {
            return Err("restore mismatch".into());
        }
        if restore {
            dst.execute("UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state IN ('scheduled','claimed')",[]).map_err(err)?;
        }
        let checked = verify(&dst)?;
        dst.close().map_err(|(_, e)| err(e))?;
        OpenOptions::new()
            .write(true)
            .open(&staged)
            .and_then(|f| f.sync_all())
            .map_err(|_| "cannot flush snapshot")?;
        // A single no-replace link publishes the complete database even if a competing
        // process created 'to' while this backup was running. No fallback to overwrite.
        std::fs::hard_link(&staged, to)
            .map_err(|_| "destination exists or hard links unavailable")?;
        Ok(checked)
    })();
    let _ = std::fs::remove_file(&staged);
    result
}
#[cfg(test)]
#[test]
fn interrupted_restore_is_never_published() {
    if let Some(path) = std::env::var_os("POSTRAL_STAGED_RESTORE_TEST") {
        let dir = Path::new(&path);
        copy_staged(&dir.join("source.db"), &dir.join("new.db"), true, || {
            std::process::exit(73)
        })
        .unwrap();
        panic!("expected interruption");
    }
    let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
    std::fs::create_dir(&dir).unwrap();
    let source = dir.join("source.db");
    let target = dir.join("new.db");
    let mut db = open(&source).unwrap();
    let b = dispatch(&mut db, json!({"op":"brand","name":"fixture"})).unwrap();
    for (op, rev) in [("draft", 0), ("approve", 1), ("schedule", 2)] {
        dispatch_at(&mut db,json!({"op":op,"rev":rev,"at":100,"id":"one","brand":b["id"],"account":"x","body":"pending"}),10).unwrap();
    }
    drop(db);
    let rc = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "interrupted_restore_is_never_published"])
        .env("POSTRAL_STAGED_RESTORE_TEST", &dir)
        .status()
        .unwrap();
    assert_eq!(rc.code(), Some(73));
    assert!(!target.exists());
    assert!(
        copy_staged(&source, &target, true, || std::fs::write(&target, b"other")
            .unwrap())
        .is_err()
    );
    assert_eq!(std::fs::read(&target).unwrap(), b"other");
    std::fs::remove_file(&target).unwrap();
    copy_db(&source, &target, true).unwrap();
    let mut db = open(&target).unwrap();
    assert!(claim(&mut db, 101).unwrap().is_none());
    assert_eq!(
        dispatch(&mut db, json!({"op":"snapshot"})).unwrap()["posts"][0]["state"],
        "uncertain"
    );
    drop(db);
    for f in std::fs::read_dir(&dir).unwrap() {
        std::fs::remove_file(f.unwrap().path()).unwrap();
    }
    std::fs::remove_dir(&dir).unwrap();
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Post {
    pub id: String,
    pub brand: String,
    pub account: String,
    pub body: String,
    pub at: i64,
    pub state: String,
    pub rev: i64,
}
fn post(r: &Row) -> rusqlite::Result<Post> {
    Ok(Post {
        id: r.get("id")?,
        brand: r.get("brand")?,
        account: r.get("account")?,
        body: r.get("body")?,
        at: r.get("at")?,
        state: r.get("state")?,
        rev: r.get("rev")?,
    })
}
fn one(c: &Connection, b: &str, id: &str) -> R<Post> {
    c.query_row("select * from posts where brand=? and id=?", [b, id], post)
        .optional()
        .map_err(err)?
        .ok_or("conflict".into())
}
fn list(c: &Connection, scope: Option<&str>) -> R<Value> {
    let mut q = c
        .prepare("select id,name from brands where ?1 is null or id=?1 order by rowid")
        .map_err(err)?;
    let brands = q
        .query_map([scope], |r| {
            Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,String>(1)?}))
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let mut q = c
        .prepare("select * from posts where ?1 is null or brand=?1 order by rowid desc")
        .map_err(err)?;
    let posts = q
        .query_map([scope], post)
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    Ok(json!({"brands":brands,"posts":posts}))
}
fn val<'a>(v: &'a Value, key: &str, max: usize) -> R<&'a str> {
    v[key]
        .as_str()
        .filter(|s| !s.trim().is_empty() && s.chars().count() <= max && !s.contains('\0'))
        .ok_or("invalid".into())
}
fn id<'a>(v: &'a Value, key: &str) -> R<&'a str> {
    let s = val(v, key, 100)?;
    if !s
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
    {
        return Err("invalid".into());
    }
    Ok(s)
}
fn body<'a>(v: &'a Value, account: &str) -> R<&'a str> {
    // Mirror the v3 weight ranges for common text. The reference counter remains authoritative.
    let s = val(v, "body", if account == "threads" { 500 } else { 8192 })?;
    if account == "x" && rehearsal_weight(s) > 280 {
        return Err("invalid".into());
    }
    Ok(s)
}
fn rehearsal_weight(text: &str) -> usize {
    use unicode_normalization::UnicodeNormalization;
    use unicode_segmentation::UnicodeSegmentation;
    let normalized: String = text.nfc().collect();
    normalized
        .split_inclusive(char::is_whitespace)
        .map(|part| {
            let token = part
                .trim_end()
                .trim_end_matches(['.', ',', '!', '?', ':', ';', '،', '؟', '。']);
            if let Some(host) = token
                .strip_prefix("https://")
                .or_else(|| token.strip_prefix("http://"))
            {
                if host
                    .split('/')
                    .next()
                    .is_some_and(|s| s.contains('.') && !s.starts_with('.'))
                {
                    return 23
                        + part[token.len()..]
                            .chars()
                            .map(|x| if (x as u32) <= 4351 { 1 } else { 2 })
                            .sum::<usize>();
                }
            }
            part.graphemes(true)
                .map(|g| {
                    if g.chars()
                        .any(|c| matches!(c as u32, 0x1f000..=0x1faff | 0xfe0f))
                    {
                        return 2;
                    }
                    g.chars()
                        .map(|c| match c as u32 {
                            0..=4351 | 8192..=8205 | 8208..=8223 | 8242..=8247 => 1,
                            _ => 2,
                        })
                        .sum::<usize>()
                })
                .sum::<usize>()
        })
        .sum()
}
pub fn local_time(zone: &str, wall: &str) -> R<i64> {
    let zone = zone.parse::<chrono_tz::Tz>().map_err(|_| "invalid zone")?;
    let local = chrono::NaiveDateTime::parse_from_str(wall, "%Y-%m-%dT%H:%M")
        .map_err(|_| "invalid date")?;
    zone.from_local_datetime(&local)
        .single()
        .map(|d| d.timestamp())
        .ok_or("skipped or ambiguous wall time".into())
}
pub fn dispatch(db: &mut Connection, v: Value) -> R<Value> {
    dispatch_at(db, v, Utc::now().timestamp())
}
pub fn dispatch_at(db: &mut Connection, v: Value, now: i64) -> R<Value> {
    let op = val(&v, "op", 30)?;
    if op == "snapshot" {
        let t = db.transaction().map_err(err)?;
        let result = list(
            &t,
            if v.get("brand").is_some() {
                Some(id(&v, "brand")?)
            } else {
                None
            },
        )?;
        t.commit().map_err(err)?;
        return Ok(result);
    }
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let result = match op {
        "brand" => {
            let name = val(&v, "name", 80)?.trim();
            if name.chars().any(char::is_control) {
                return Err("invalid".into());
            }
            let key = Uuid::new_v4().to_string();
            tx.execute("insert into brands values(?,?)", [&key, name])
                .map_err(err)?;
            tx.execute(
                "insert into audit(brand,id,event,at,rev) values(?1,?1,'brand',?2,1)",
                params![key, now],
            )
            .map_err(err)?;
            json!({"id":key,"name":name})
        }
        "bulk" => {
            let items = v["items"]
                .as_array()
                .filter(|a| !a.is_empty() && a.len() <= 500)
                .ok_or("invalid")?;
            let b = id(&v, "brand")?;
            let mut out = Vec::new();
            for item in items {
                if item["brand"] != b || !matches!(item["op"].as_str(), Some("draft" | "schedule"))
                {
                    return Err("invalid".into());
                }
                out.push(change(&tx, item, now)?);
            }
            json!(out)
        }
        "history" => {
            let b = id(&v, "brand")?;
            let key = id(&v, "id")?;
            one(&tx, b, key)?;
            let mut q = tx
                .prepare("select event,at,rev from audit where brand=? and id=? order by sequence")
                .map_err(err)?;
            let items=q.query_map([b,key],|r|Ok(json!({"event":r.get::<_,String>(0)?,"at":r.get::<_,i64>(1)?,"rev":r.get::<_,i64>(2)?}))).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
            json!(items)
        }
        _ => change(&tx, &v, now)?,
    };
    tx.commit().map_err(err)?;
    Ok(result)
}
fn change(c: &Connection, v: &Value, now: i64) -> R<Value> {
    let b = id(v, "brand")?;
    let key = id(v, "id")?;
    let op = val(v, "op", 30)?;
    if op == "draft" {
        let account = val(v, "account", 20)?;
        if !matches!(account, "x" | "threads") {
            return Err("invalid".into());
        }
        let text = body(v, account)?;
        c.execute("insert into posts(brand,id,account,original,body) values(?1,?2,?3,?4,?4) on conflict(id) do nothing",params![b,key,account,text]).map_err(err)?;
        let same:bool=c.query_row("select exists(select 1 from posts where brand=? and id=? and account=? and original=?)",params![b,key,account,text],|r|r.get(0)).map_err(err)?;
        if !same {
            return Err("conflict".into());
        }
    } else {
        let p = one(c, b, key)?;
        if v["rev"].as_i64() != Some(p.rev) {
            return Err("conflict".into());
        }
        let mut at = p.at;
        let mut text = p.body.as_str();
        let next = match (op, p.state.as_str()) {
            ("edit", "draft" | "approved") => {
                text = body(v, &p.account)?;
                "draft"
            }
            ("approve", "draft") => "approved",
            ("schedule", "approved") | ("reschedule", "scheduled") => {
                at = v["at"]
                    .as_i64()
                    .filter(|&x| x >= now && x < 253402300800)
                    .ok_or("invalid")?;
                "scheduled"
            }
            ("cancel", "scheduled") => "canceled",
            ("reopen", "canceled" | "missed") => {
                at = 0;
                "draft"
            }
            _ => return Err("conflict".into()),
        };
        if c.execute(
            "update posts set body=?,state=?,rev=rev+1,at=? where brand=? and id=? and rev=?",
            params![text, next, at, b, key, p.rev],
        )
        .map_err(err)?
            != 1
        {
            return Err("conflict".into());
        }
    }
    Ok(json!(one(c, b, key)?))
}
#[derive(Debug)]
pub struct Claim {
    pub brand: String,
    pub id: String,
    pub attempt: String,
}
pub fn claim(db: &mut Connection, now: i64) -> R<Option<Claim>> {
    let t = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    t.execute("UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state='claimed' AND lease<=?",[now]).map_err(err)?;
    t.execute(
        "UPDATE posts SET state='missed',rev=rev+1 WHERE state='scheduled' AND at<?",
        [now - 900],
    )
    .map_err(err)?;
    let token = Uuid::new_v4().to_string();
    let out=t.query_row("UPDATE posts SET state='claimed',lease=?1+120,attempt=?2,rev=rev+1
 WHERE rowid=(SELECT p.rowid FROM posts p WHERE p.state='scheduled' AND p.at<=?1
 AND NOT EXISTS (SELECT 1 FROM posts q WHERE q.state='claimed' AND q.brand=p.brand AND q.account=p.account)
 ORDER BY p.at,p.rowid LIMIT 1) RETURNING brand,id",params![now,token],|r|Ok(Claim{brand:r.get(0)?,id:r.get(1)?,attempt:token.clone()})).optional().map_err(err)?;
    t.commit().map_err(err)?;
    Ok(out)
}
pub fn finish(db: &Connection, c: &Claim, now: i64) -> R<()> {
    let n=db.execute("UPDATE posts SET state='simulated',lease=NULL,rev=rev+1 WHERE brand=? AND id=? AND state='claimed' AND attempt=? AND lease>?",params![c.brand,c.id,c.attempt,now]).map_err(err)?;
    if n != 1 {
        return Err("expired or superseded claim".into());
    }
    Ok(())
}
pub fn tick(db: &mut Connection) -> R<usize> {
    let mut n = 0;
    while n < 64 {
        let Some(job) = claim(db, Utc::now().timestamp())? else {
            break;
        };
        finish(db, &job, Utc::now().timestamp())?;
        n += 1;
    }
    Ok(n)
}
