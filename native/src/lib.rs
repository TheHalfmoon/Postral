#![forbid(unsafe_code)]
pub mod agents;
pub mod media;
pub mod redact;
pub mod workspace;
use chrono::{LocalResult, Offset, TimeZone, Utc};
use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{fs::OpenOptions, path::Path, time::Duration};
use uuid::Uuid;
type R<T> = Result<T, String>;
const APP: i64 = 1347638354;
const SCHEMA_V1: &str = include_str!("../migrations/001.sql");
const SCHEMA_V2: &str = include_str!("../migrations/002.sql");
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
        t.execute_batch(SCHEMA_V1).map_err(err)?;
    }
    migrate(&t)?;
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
// Run inside the writer's transaction, including when upgrading a staged restore.
fn migrate(tx: &rusqlite::Transaction<'_>) -> R<()> {
    match version(tx)? {
        (APP, 1) => {
            let before = verify(tx)?;
            tx.execute_batch(SCHEMA_V2).map_err(err)?;
            if version(tx)? != (APP, 2) || verify(tx)? != before {
                return Err("migration mismatch".into());
            }
        }
        (APP, 2) => check_schema(tx, 2)?,
        _ => return Err("unsupported database".into()),
    }
    Ok(())
}
fn check_schema(db: &Connection, version: i64) -> R<()> {
    // Keep extra import staging tables, but require the scheduler's columns,
    // mutation triggers and uniqueness indexes before allowing any worker.
    db.prepare("SELECT id,name FROM brands").map_err(err)?;
    db.prepare("SELECT brand,id,account,original,body,at,state,rev,lease,attempt FROM posts")
        .map_err(err)?;
    db.prepare("SELECT sequence,brand,id,event,at,rev FROM audit")
        .map_err(err)?;
    db.prepare("SELECT brand,id,rev,body FROM revisions")
        .map_err(err)?;
    // Compare the actual definitions with the migration output for this version.
    // A trigger or partial unique index with the right name can still do nothing.
    fn required(db: &Connection) -> rusqlite::Result<Vec<String>> {
        let mut query = db.prepare(
            "SELECT replace(sql,char(13)||char(10),char(10)) FROM sqlite_schema WHERE name IN
            ('account_busy','due','on_changed','on_added','one_simulation',
             'one_simulation_per_attempt') ORDER BY name",
        )?;
        query.query_map([], |r| r.get(0))?.collect()
    }
    let model = Connection::open_in_memory().map_err(err)?;
    model.execute_batch(SCHEMA_V1).map_err(err)?;
    if version == 2 {
        model.execute_batch(SCHEMA_V2).map_err(err)?;
    }
    if required(db).map_err(err)? != required(&model).map_err(err)? {
        return Err("incomplete database".into());
    }
    if version == 2 {
        db.prepare("SELECT local_zone,local_wall,offset_seconds FROM posts")
            .map_err(err)?;
        db.prepare("SELECT attempt FROM audit").map_err(err)?;
    }
    Ok(())
}
pub fn verify(db: &Connection) -> R<Value> {
    let schema = version(db)?;
    if !matches!(schema, (APP, 1 | 2))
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
    check_schema(db, schema.1)?;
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
            let tx = dst
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(err)?;
            migrate(&tx)?;
            tx.execute("UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state IN ('scheduled','claimed')",[]).map_err(err)?;
            tx.commit().map_err(err)?;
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
#[serde(rename_all = "camelCase")]
pub struct LocalSchedule {
    pub zone: String,
    pub wall: String,
    pub offset_seconds: i32,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Post {
    pub id: String,
    pub brand: String,
    pub account: String,
    pub body: String,
    pub at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local: Option<LocalSchedule>,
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
        local: match r.get("local_zone")? {
            Some(zone) => Some(LocalSchedule {
                zone,
                wall: r.get("local_wall")?,
                offset_seconds: r.get("offset_seconds")?,
            }),
            None => None,
        },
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
            if token
                .strip_prefix("https://")
                .or_else(|| token.strip_prefix("http://"))
                .and_then(|host| host.split('/').next())
                .is_some_and(|s| s.contains('.') && !s.starts_with('.'))
            {
                return 23
                    + part[token.len()..]
                        .chars()
                        .map(|x| if (x as u32) <= 4351 { 1 } else { 2 })
                        .sum::<usize>();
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
    resolve_local(zone, wall, None).map(|(at, _)| at)
}
fn resolve_local(zone: &str, wall: &str, choice: Option<i32>) -> R<(i64, i32)> {
    let zone = zone.parse::<chrono_tz::Tz>().map_err(|_| "invalid zone")?;
    const FORMAT: &str = "%Y-%m-%dT%H:%M";
    let local = chrono::NaiveDateTime::parse_from_str(wall, FORMAT).map_err(|_| "invalid date")?;
    if local.format(FORMAT).to_string() != wall {
        return Err("invalid date".into());
    }
    let offset = |d: &chrono::DateTime<chrono_tz::Tz>| d.offset().fix().local_minus_utc();
    let resolved = match zone.from_local_datetime(&local) {
        LocalResult::None => return Err("nonexistent local time".into()),
        LocalResult::Single(d) => d,
        LocalResult::Ambiguous(first, second) => match choice {
            Some(n) if n == offset(&first) => first,
            Some(n) if n == offset(&second) => second,
            Some(_) => return Err("offset mismatch".into()),
            None => {
                return Err(format!(
                    "ambiguous local time (choose offsetSeconds {} or {})",
                    offset(&first),
                    offset(&second)
                ));
            }
        },
    };
    if choice.is_some_and(|n| n != offset(&resolved)) {
        return Err("offset mismatch".into());
    }
    Ok((resolved.timestamp(), offset(&resolved)))
}
fn schedule_time(v: &Value, now: i64) -> R<(i64, Option<LocalSchedule>)> {
    let (at, local) = match (v.get("at"), v.get("local")) {
        (Some(at), None) => (at.as_i64().ok_or("invalid")?, None),
        (None, Some(local)) => {
            let fields = local.as_object().ok_or("invalid")?;
            if fields
                .keys()
                .any(|k| !matches!(k.as_str(), "zone" | "wall" | "offsetSeconds"))
            {
                return Err("invalid".into());
            }
            let zone = val(local, "zone", 128)?;
            let wall = val(local, "wall", 16)?;
            let choice = fields
                .get("offsetSeconds")
                .map(|n| {
                    n.as_i64()
                        .and_then(|n| i32::try_from(n).ok())
                        .ok_or("invalid")
                })
                .transpose()?;
            let (at, offset_seconds) = resolve_local(zone, wall, choice)?;
            (
                at,
                Some(LocalSchedule {
                    zone: zone.into(),
                    wall: wall.into(),
                    offset_seconds,
                }),
            )
        }
        _ => return Err("invalid".into()),
    };
    if at < now || !(1..253402300800).contains(&at) {
        return Err("invalid".into());
    }
    Ok((at, local))
}
pub fn dispatch(db: &mut Connection, v: Value) -> R<Value> {
    dispatch_inner(db, v, None)
}
pub fn dispatch_at(db: &mut Connection, v: Value, now: i64) -> R<Value> {
    dispatch_inner(db, v, Some(now))
}
fn dispatch_inner(db: &mut Connection, v: Value, now: Option<i64>) -> R<Value> {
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
    let now = now.unwrap_or_else(|| Utc::now().timestamp());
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
        "set_priority" => {
            let b = id(&v, "brand")?;
            let key = id(&v, "id")?;
            let priority = v["priority"]
                .as_i64()
                .filter(|p| (-10..=10).contains(p))
                .ok_or("invalid")?;
            one(&tx, b, key)?;
            tx.execute_batch(
                "CREATE TABLE IF NOT EXISTS post_priority(
                   brand TEXT NOT NULL,
                   id TEXT NOT NULL,
                   priority INTEGER NOT NULL CHECK(priority BETWEEN -10 AND 10),
                   PRIMARY KEY(brand,id),
                   FOREIGN KEY(brand,id) REFERENCES posts(brand,id) ON DELETE CASCADE
                 )",
            )
            .map_err(err)?;
            tx.execute(
                "INSERT INTO post_priority(brand,id,priority) VALUES(?1,?2,?3)
                 ON CONFLICT(brand,id) DO UPDATE SET priority=excluded.priority",
                params![b, key, priority],
            )
            .map_err(err)?;
            json!({"brand":b,"id":key,"priority":priority})
        }
        "search" => {
            let b = id(&v, "brand")?;
            let raw_query = val(&v, "query", 200)?.trim().to_string();
            let query_lower = raw_query.to_lowercase();
            let limit = v
                .get("limit")
                .and_then(|n| n.as_i64())
                .unwrap_or(50)
                .clamp(1, 200);
            // Populate a transaction-local temp FTS5 index (leaving main PRAGMA user_version=2 untouched).
            tx.execute_batch(
                "CREATE VIRTUAL TABLE IF NOT EXISTS temp.rc5_fts USING fts5(id UNINDEXED, body, tokenize='unicode61');
                 DELETE FROM temp.rc5_fts;",
            )
            .map_err(err)?;
            tx.execute(
                "INSERT INTO temp.rc5_fts(id, body) SELECT id, body FROM main.posts WHERE brand=?1",
                [b],
            )
            .map_err(err)?;
            let fts_query = format!("\"{}\"", raw_query.replace('"', "\"\""));
            let mut matched: Vec<Post> = {
                let mut q = tx
                    .prepare(
                        "SELECT p.* FROM main.posts p
                         WHERE p.brand=?1
                           AND p.id IN (SELECT id FROM temp.rc5_fts WHERE rc5_fts MATCH ?2)
                         ORDER BY p.rowid DESC LIMIT ?3",
                    )
                    .map_err(err)?;
                q.query_map(params![b, fts_query, limit], post)
                    .map_err(err)?
                    .collect::<rusqlite::Result<Vec<_>>>()
                    .map_err(err)?
            };
            if matched.is_empty() && !query_lower.is_empty() {
                let mut q = tx
                    .prepare("SELECT * FROM main.posts WHERE brand=?1 ORDER BY rowid DESC")
                    .map_err(err)?;
                let rows = q
                    .query_map([b], post)
                    .map_err(err)?
                    .collect::<rusqlite::Result<Vec<_>>>()
                    .map_err(err)?;
                matched = rows
                    .into_iter()
                    .filter(|p| p.body.to_lowercase().contains(&query_lower))
                    .take(limit as usize)
                    .collect();
            }
            json!({"brand":b,"query":query_lower,"posts":matched})
        }
        "purge" => {
            let cutoff = v["before"].as_i64().filter(|c| *c > 0).ok_or("invalid")?;
            let dry_run = v.get("dryRun").and_then(|x| x.as_bool()).unwrap_or(false);
            let eligible: i64 = tx
                .query_row(
                    "SELECT count(*) FROM posts WHERE state IN ('simulated','canceled','missed') AND at>0 AND at<?1",
                    [cutoff],
                    |r| r.get(0),
                )
                .map_err(err)?;
            if !dry_run && eligible > 0 {
                tx.execute(
                    "DELETE FROM revisions WHERE EXISTS(
                       SELECT 1 FROM posts p WHERE p.brand=revisions.brand AND p.id=revisions.id
                         AND p.state IN ('simulated','canceled','missed') AND p.at>0 AND p.at<?1
                     )",
                    [cutoff],
                )
                .map_err(err)?;
                tx.execute(
                    "DELETE FROM posts WHERE state IN ('simulated','canceled','missed') AND at>0 AND at<?1",
                    [cutoff],
                )
                .map_err(err)?;
            }
            json!({"eligible":eligible,"purged":if dry_run { 0 } else { eligible },"dryRun":dry_run})
        }
        "storage_stats" => {
            let pages: i64 = tx.query_row("PRAGMA page_count", [], |r| r.get(0)).map_err(err)?;
            let page_size: i64 = tx.query_row("PRAGMA page_size", [], |r| r.get(0)).map_err(err)?;
            let brands: i64 = tx.query_row("SELECT count(*) FROM brands", [], |r| r.get(0)).map_err(err)?;
            let posts: i64 = tx.query_row("SELECT count(*) FROM posts", [], |r| r.get(0)).map_err(err)?;
            let draft: i64 = tx.query_row("SELECT count(*) FROM posts WHERE state='draft'", [], |r| r.get(0)).map_err(err)?;
            let scheduled: i64 = tx.query_row("SELECT count(*) FROM posts WHERE state IN ('approved','scheduled','claimed')", [], |r| r.get(0)).map_err(err)?;
            let terminal: i64 = tx.query_row("SELECT count(*) FROM posts WHERE state IN ('simulated','canceled','missed')", [], |r| r.get(0)).map_err(err)?;
            let uncertain: i64 = tx.query_row("SELECT count(*) FROM posts WHERE state='uncertain'", [], |r| r.get(0)).map_err(err)?;
            let revisions: i64 = tx.query_row("SELECT count(*) FROM revisions", [], |r| r.get(0)).map_err(err)?;
            json!({
                "bytes":pages.saturating_mul(page_size),
                "brands":brands,
                "posts":posts,
                "draft":draft,
                "scheduled":scheduled,
                "terminal":terminal,
                "uncertain":uncertain,
                "revisions":revisions
            })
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
        let mut local = p.local;
        let mut text = p.body.as_str();
        let next = match (op, p.state.as_str()) {
            ("edit", "draft" | "approved") => {
                text = body(v, &p.account)?;
                "draft"
            }
            ("approve", "draft") => "approved",
            ("schedule", "approved") | ("reschedule", "scheduled") => {
                (at, local) = schedule_time(v, now)?;
                "scheduled"
            }
            ("cancel", "scheduled") => "canceled",
            ("reopen", "canceled" | "missed") => {
                at = 0;
                local = None;
                "draft"
            }
            _ => return Err("conflict".into()),
        };
        if c.execute(
            "UPDATE posts SET body=?,state=?,rev=rev+1,at=?,local_zone=?,local_wall=?,offset_seconds=?
             WHERE brand=? AND id=? AND rev=? AND state=?",
            params![
                text, next, at,
                local.as_ref().map(|l| &l.zone),
                local.as_ref().map(|l| &l.wall),
                local.as_ref().map(|l| l.offset_seconds),
                b, key, p.rev, p.state
            ],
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
    pub rev: i64,
    pub lease: i64,
}
const LEASE_SECONDS: i64 = 120;
const GRACE_SECONDS: i64 = 900;
pub fn claim(db: &mut Connection, now: i64) -> R<Option<Claim>> {
    claim_inner(db, Some(now))
}
fn claim_inner(db: &mut Connection, now: Option<i64>) -> R<Option<Claim>> {
    let t = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    // Waiting for a writer must not extend the grace period or shorten a lease.
    let now = now.unwrap_or_else(|| Utc::now().timestamp());
    t.execute("UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state='claimed' AND lease<=?",[now]).map_err(err)?;
    t.execute(
        "UPDATE posts SET state='missed',rev=rev+1 WHERE state='scheduled' AND at<?",
        [now.saturating_sub(GRACE_SECONDS)],
    )
    .map_err(err)?;
    let lease = now.checked_add(LEASE_SECONDS).ok_or("invalid time")?;
    let has_priority: bool = t
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='post_priority')",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    let query_sql = if has_priority {
        "UPDATE posts SET state='claimed',lease=?2,attempt=?3,rev=rev+1
         WHERE rowid=(SELECT p.rowid FROM posts p
           LEFT JOIN post_priority pp ON pp.brand=p.brand AND pp.id=p.id
           WHERE p.state='scheduled' AND p.at<=?1
           AND NOT EXISTS (SELECT 1 FROM posts q WHERE q.state='claimed'
                           AND q.brand=p.brand AND q.account=p.account)
           ORDER BY coalesce(pp.priority,0) DESC, p.at, p.rowid LIMIT 1)
         RETURNING brand,id,attempt,rev,lease"
    } else {
        "UPDATE posts SET state='claimed',lease=?2,attempt=?3,rev=rev+1
         WHERE rowid=(SELECT p.rowid FROM posts p WHERE p.state='scheduled' AND p.at<=?1
           AND NOT EXISTS (SELECT 1 FROM posts q WHERE q.state='claimed'
                           AND q.brand=p.brand AND q.account=p.account)
           ORDER BY p.at,p.rowid LIMIT 1)
         RETURNING brand,id,attempt,rev,lease"
    };
    let out = t
        .query_row(
            query_sql,
            params![now, lease, Uuid::new_v4().to_string()],
            |r| {
                Ok(Claim {
                    brand: r.get(0)?,
                    id: r.get(1)?,
                    attempt: r.get(2)?,
                    rev: r.get(3)?,
                    lease: r.get(4)?,
                })
            },
        )
        .optional()
        .map_err(err)?;
    t.commit().map_err(err)?;
    Ok(out)
}

/// Immediately fence crashed claims and retire overdue schedules after machine restart (PR-REL-1926).
pub fn recover_now(db: &mut Connection) -> R<Value> {
    recover_on_startup(db, Utc::now().timestamp())
}
pub fn recover_on_startup(db: &mut Connection, now: i64) -> R<Value> {
    let t = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let uncertain = t
        .execute(
            "UPDATE posts SET state='uncertain',lease=NULL,rev=rev+1 WHERE state='claimed'",
            [],
        )
        .map_err(err)?;
    let missed = t
        .execute(
            "UPDATE posts SET state='missed',rev=rev+1 WHERE state='scheduled' AND at<?1",
            [now.saturating_sub(GRACE_SECONDS)],
        )
        .map_err(err)?;
    let pending: i64 = t
        .query_row("SELECT count(*) FROM posts WHERE state='scheduled'", [], |r| {
            r.get(0)
        })
        .map_err(err)?;
    t.commit().map_err(err)?;
    Ok(json!({"uncertain":uncertain,"missed":missed,"pending":pending}))
}
pub fn finish(db: &Connection, c: &Claim, now: i64) -> R<()> {
    finish_claim(db, c, Some(now))
}
fn finish_claim(db: &Connection, c: &Claim, now: Option<i64>) -> R<()> {
    // A late or clock-regressed completion fences only its own attempt. For a
    // live worker SQLite reads the clock after acquiring the write lock.
    let tx =
        rusqlite::Transaction::new_unchecked(db, TransactionBehavior::Immediate).map_err(err)?;
    let last_event: i64 = tx
        .query_row("SELECT coalesce(max(sequence),0) FROM audit", [], |r| {
            r.get(0)
        })
        .map_err(err)?;
    let state = tx
        .query_row(
            "UPDATE posts SET state=CASE
           WHEN coalesce(?1,unixepoch())>=lease-?2 AND coalesce(?1,unixepoch())<lease
           THEN 'simulated' ELSE 'uncertain' END,lease=NULL,rev=rev+1
         WHERE brand=?3 AND id=?4 AND state='claimed' AND attempt=?5 AND rev=?6 AND lease=?7
         RETURNING state",
            params![now, LEASE_SECONDS, c.brand, c.id, c.attempt, c.rev, c.lease],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(err)?;
    // RETURNING sees the post before AFTER triggers run. A silently skipped
    // audit insert must never leave a simulated post without its new receipt.
    if state.as_deref() == Some("simulated") {
        let recorded: bool = tx
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM posts p JOIN audit a ON a.brand=p.brand AND a.id=p.id
                    WHERE p.brand=?1 AND p.id=?2 AND p.attempt=?3 AND p.rev=?4+1
                      AND p.state='simulated' AND p.lease IS NULL
                      AND a.event='simulated' AND a.attempt=p.attempt AND a.rev=p.rev
                      AND a.sequence>?5
                )",
                params![c.brand, c.id, c.attempt, c.rev, last_event],
                |r| r.get(0),
            )
            .map_err(err)?;
        if !recorded {
            return Err("missing or mismatched simulation receipt".into());
        }
    }
    // RETURNING can yield a row before SQLite checks deferred constraints.
    // Commit uncertain transitions too, even though the caller gets an error.
    tx.commit().map_err(err)?;
    if state.as_deref() != Some("simulated") {
        return Err("expired or superseded claim".into());
    }
    Ok(())
}
pub fn tick(db: &mut Connection) -> R<usize> {
    let mut n = 0;
    while n < 64 {
        let Some(job) = claim_inner(db, None)? else {
            break;
        };
        finish_claim(db, &job, None)?;
        n += 1;
    }
    Ok(n)
}
