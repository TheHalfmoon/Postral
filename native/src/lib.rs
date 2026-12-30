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
        file.open(to)
            .map_err(|_| "destination unavailable or exists")?,
    );
    let result = (|| {
        let mut dst = Connection::open(to).map_err(err)?;
        dst.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;")
            .map_err(err)?;
        rusqlite::backup::Backup::new(&src, &mut dst)
            .map_err(err)?
            .run_to_completion(128, Duration::from_millis(2), None)
            .map_err(err)?;
        if verify(&dst)? != counts {
            return Err("restore mismatch".into());
        }
        if restore {
            dst.execute("UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state IN ('scheduled','claimed')",[]).map_err(err)?;
        }
        verify(&dst)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(to);
    }
    result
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
    use unicode_segmentation::UnicodeSegmentation;
    text.split_inclusive(char::is_whitespace)
        .map(|part| {
            let token = part.trim_end();
            if let Some(host) = token
                .strip_prefix("https://")
                .or_else(|| token.strip_prefix("http://"))
            {
                if host
                    .split('/')
                    .next()
                    .is_some_and(|s| s.contains('.') && !s.starts_with('.'))
                {
                    return 23 + part[token.len()..].chars().count();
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
