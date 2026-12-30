#![forbid(unsafe_code)]
use postral::{agents, media};
use serde_json::{Value, json};
use std::{
    env,
    io::{self, Read},
    path::{Path, PathBuf},
};
fn arg(a: &[String], n: usize) -> Result<&str, String> {
    a.get(n)
        .map(String::as_str)
        .ok_or("argument required".into())
}
fn run() -> Result<(), String> {
    let mut a: Vec<_> = env::args().skip(1).collect();
    if a.is_empty() || a[0] == "--help" {
        println!(
            "Postral Studio 0.1 • Local rehearsal only\npostral [--db FILE] json|snapshot|tick|worker|verify|backup NEW|restore BACKUP NEW|mcp BRAND\npostral media probe|thumbnail FILE\npostral ai --consent ACTION MODEL < selected-text.txt\npostral time ZONE YYYY-MM-DDTHH:MM"
        );
        return Ok(());
    }
    let file = if a[0] == "--db" {
        let p = PathBuf::from(arg(&a, 1)?);
        a.drain(..2);
        Some(p)
    } else {
        env::var_os("POSTRAL_DB").map(PathBuf::from)
    };
    let cmd = arg(&a, 0)?;
    let out = match cmd {
        "media" => media::media(&a[1..])?,
        "ai" => media::ai(&a[1..])?,
        "time" => json!({"at":postral::local_time(arg(&a,1)?,arg(&a,2)?)?}),
        "restore" => postral::copy_db(Path::new(arg(&a, 1)?), Path::new(arg(&a, 2)?), true)?,
        _ => {
            let path = if let Some(p) = file {
                p
            } else {
                let root = env::var_os("LOCALAPPDATA")
                    .or_else(|| env::var_os("XDG_DATA_HOME"))
                    .map(PathBuf::from)
                    .or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
                    .ok_or("use --db FILE")?
                    .join("Postral");
                std::fs::create_dir_all(&root).map_err(|_| "cannot create profile")?;
                root.join("postral.db")
            };
            if matches!(cmd, "backup" | "verify" | "mcp" | "worker") && !path.is_file() {
                return Err("profile does not exist".into());
            }
            if cmd == "verify" {
                println!("{}", postral::inspect(&path)?);
                return Ok(());
            }
            if cmd == "backup" {
                println!(
                    "{}",
                    postral::copy_db(&path, Path::new(arg(&a, 1)?), false)?
                );
                return Ok(());
            }
            let mut db = postral::open(&path)?;
            match cmd {
                "mcp" => return agents::mcp(&mut db, arg(&a, 1)?),
                "tick" => json!({"simulated":postral::tick(&mut db)?}),
                "worker" => loop {
                    postral::tick(&mut db)?;
                    std::thread::sleep(std::time::Duration::from_secs(3));
                },
                "json" => {
                    let mut data = Vec::new();
                    io::stdin()
                        .take(1_048_577)
                        .read_to_end(&mut data)
                        .map_err(|_| "read failed")?;
                    if data.len() > 1_048_576 {
                        return Err("input too large".into());
                    }
                    let req: Value = serde_json::from_slice(&data).map_err(|_| "invalid JSON")?;
                    postral::dispatch(&mut db, req)?
                }
                "snapshot" => postral::dispatch(&mut db, json!({"op":"snapshot"}))?,
                _ => return Err("unknown command, see --help".into()),
            }
        }
    };
    println!("{out}");
    Ok(())
}
fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
