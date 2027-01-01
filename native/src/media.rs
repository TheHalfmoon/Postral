//! Optional tools. No database, provider account, or credentials are passed in.
use serde_json::{Value, json};
use std::{
    fs::{self, OpenOptions},
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
const MAX_INPUT: u64 = 64 * 1024 * 1024;
const MAX_OUTPUT: u64 = 1024 * 1024;

fn local(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        !matches!(path.components().next(), Some(Component::Prefix(p))
            if !matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
    }
    #[cfg(not(windows))]
    {
        !path.as_os_str().is_empty()
    }
}

// The operator selects a trusted installation. Never resolve codecs by PATH
// or let FFmpeg parse user-supplied filenames, options or network URLs.
fn codec(program: &str, format: &str, bytes: &[u8], options: &[&str]) -> Result<Vec<u8>> {
    let dir = PathBuf::from(
        std::env::var_os("POSTRAL_FFMPEG_DIR")
            .ok_or("set POSTRAL_FFMPEG_DIR to a reviewed installation")?,
    );
    if !dir.is_absolute() || !local(&dir) {
        return Err("invalid codec directory".into());
    }
    let exe = dir.join(format!("{program}{}", std::env::consts::EXE_SUFFIX));
    let exe = exe.canonicalize().map_err(|_| "codec unavailable")?;
    if !local(&exe) || !exe.is_file() {
        return Err("invalid codec".into());
    }
    let mut command = Command::new(&exe);
    command
        .env_clear()
        .current_dir(exe.parent().ok_or("invalid codec")?);
    #[cfg(windows)]
    if let Some(root) = std::env::var_os("SystemRoot") {
        command.env("SystemRoot", root);
    }
    let mut child = command
        .args([
            "-v",
            "error",
            "-max_alloc",
            "67108864",
            "-protocol_whitelist",
            "pipe",
            "-threads",
            "1",
            "-f",
            format,
            "-i",
            "pipe:0",
        ])
        .args(options)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "codec unavailable")?;
    let mut input = child.stdin.take().expect("piped stdin");
    let output = child.stdout.take().expect("piped stdout");
    thread::scope(|s| {
        // A probe may exit before consuming the entire file.
        s.spawn(move || {
            let _ = input.write_all(bytes);
        });
        let reader = s.spawn(move || {
            let mut data = Vec::new();
            output.take(MAX_OUTPUT + 1).read_to_end(&mut data)?;
            Ok::<_, std::io::Error>(data)
        });
        let start = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(status)) if status.success() => break,
                Ok(Some(_)) => return Err("unsupported or malformed media".into()),
                Ok(None) if start.elapsed() < Duration::from_secs(10) => {
                    thread::sleep(Duration::from_millis(10))
                }
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("codec timed out or failed".into());
                }
            }
        }
        let data = reader
            .join()
            .map_err(|_| "codec output failed")?
            .map_err(|_| "codec output failed")?;
        if data.is_empty() || data.len() as u64 > MAX_OUTPUT {
            return Err("invalid output size".into());
        }
        Ok(data)
    })
}

fn probe(format: &str, data: &[u8]) -> Result<Value> {
    let raw = codec(
        "ffprobe",
        format,
        data,
        &[
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=codec_name,width,height:format=duration",
            "-of",
            "json",
        ],
    )?;
    let meta: Value = serde_json::from_slice(&raw).map_err(|_| "invalid media")?;
    let stream = &meta["streams"][0];
    let dim = |key: &str| {
        stream[key]
            .as_u64()
            .filter(|n| (1..=8192).contains(n))
            .ok_or("invalid dimensions")
    };
    let (w, h) = (dim("width")?, dim("height")?);
    if w * h > 33_554_432 {
        return Err("too many pixels".into());
    }
    let codec = stream["codec_name"].as_str().ok_or("missing codec")?;
    if !matches!(
        (format, codec),
        ("mov", "h264" | "hevc" | "av1" | "mpeg4")
            | ("jpeg_pipe", "mjpeg")
            | ("png_pipe", "png")
            | ("webp_pipe", "webp")
    ) {
        return Err("unsupported codec".into());
    }
    let duration = if format == "mov" {
        Some(
            meta["format"]["duration"]
                .as_str()
                .and_then(|x| x.parse::<f64>().ok())
                .filter(|x| *x > 0.0 && *x <= 600.0)
                .ok_or("duration unavailable or out of range")?,
        )
    } else {
        None
    };
    Ok(json!({"width":w,"height":h,"codec":codec,"durationSeconds":duration}))
}

pub fn media(args: &[String]) -> Result<Value> {
    let [action, name] = args else {
        return Err("media probe|thumbnail|preview|audio INPUT".into());
    };
    if !matches!(action.as_str(), "probe" | "thumbnail" | "preview" | "audio") {
        return Err("invalid media action".into());
    }
    let path = Path::new(name);
    if !local(path) || !path.is_file() {
        return Err("local file required".into());
    }
    let format = match path
        .extension()
        .and_then(|x| x.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "jpeg_pipe",
        "png" => "png_pipe",
        "webp" => "webp_pipe",
        "mp4" | "mov" => "mov",
        _ => return Err("unsupported media format".into()),
    };
    let file = fs::File::open(path).map_err(|_| "input unavailable")?;
    let mut data = Vec::new();
    file.take(MAX_INPUT + 1)
        .read_to_end(&mut data)
        .map_err(|_| "read error")?;
    if data.is_empty() || data.len() as u64 > MAX_INPUT {
        return Err("invalid input size".into());
    }
    let mut result = probe(format, &data)?;
    if action == "probe" {
        return Ok(result);
    }
    if matches!(action.as_str(), "preview" | "audio") {
        if format != "mov" {
            return Err("local MP4 or MOV video required".into());
        }
        // Bounded derivatives only. The demuxer reads a byte pipe and the
        // encoder never opens the destination or receives user options.
        let (extension, bytes) = if action == "preview" {
            let bytes = codec(
                "ffmpeg",
                format,
                &data,
                &[
                    "-xerror",
                    "-t",
                    "10",
                    "-map",
                    "0:v:0",
                    "-map",
                    "0:a:0?",
                    "-sn",
                    "-dn",
                    "-map_metadata",
                    "-1",
                    "-map_chapters",
                    "-1",
                    "-vf",
                    "fps=15,scale=w='min(640,iw)':h='min(360,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                    "-c:v",
                    "libvpx",
                    "-b:v",
                    "350k",
                    "-deadline",
                    "realtime",
                    "-threads",
                    "1",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "libopus",
                    "-ac",
                    "1",
                    "-b:a",
                    "32k",
                    "-f",
                    "webm",
                    "pipe:1",
                ],
            )?;
            if !bytes.starts_with(b"\x1a\x45\xdf\xa3") {
                return Err("invalid WebM preview".into());
            }
            ("webm", bytes)
        } else {
            let bytes = codec(
                "ffmpeg",
                format,
                &data,
                &[
                    "-xerror",
                    "-t",
                    "60",
                    "-map",
                    "0:a:0",
                    "-vn",
                    "-sn",
                    "-dn",
                    "-map_metadata",
                    "-1",
                    "-map_chapters",
                    "-1",
                    "-ac",
                    "1",
                    "-ar",
                    "48000",
                    "-c:a",
                    "libopus",
                    "-b:a",
                    "48k",
                    "-threads",
                    "1",
                    "-f",
                    "ogg",
                    "pipe:1",
                ],
            )?;
            if !bytes.starts_with(b"OggS") {
                return Err("invalid audio".into());
            }
            ("ogg", bytes)
        };
        result["output"] = json!(save_derivative(path, extension, &bytes)?);
        return Ok(result);
    }
    let thumbnail = codec(
        "ffmpeg",
        format,
        &data,
        &[
            "-map",
            "0:v:0",
            "-frames:v",
            "1",
            "-an",
            "-sn",
            "-dn",
            "-map_metadata",
            "-1",
            "-vf",
            "scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease",
            "-threads",
            "1",
            "-c:v",
            "png",
            "-f",
            "image2pipe",
            "pipe:1",
        ],
    )?;
    if !thumbnail.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("invalid thumbnail".into());
    }
    result["output"] = json!(save_derivative(path, "png", &thumbnail)?);
    Ok(result)
}

fn save_derivative(path: &Path, extension: &str, bytes: &[u8]) -> Result<PathBuf> {
    let dest = path.with_file_name(format!("postral-{}.{extension}", Uuid::new_v4()));
    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut file = opts.open(&dest).map_err(|_| "cannot create derivative")?;
    if file.write_all(bytes).and_then(|_| file.sync_all()).is_err() {
        drop(file);
        fs::remove_file(&dest).map_err(|_| "derivative write and cleanup failed")?;
        return Err("derivative write failed".into());
    }
    Ok(dest)
}

fn generate(mut socket: TcpStream, model: &str, instruction: &str, text: &str) -> Result<Value> {
    const FAILURE: &str = "local provider unavailable or invalid response";
    let payload = json!({"model":model,"stream":false,"system":instruction,"prompt":text,
        "options":{"num_predict":512}})
    .to_string();
    let req = format!(
        "POST /api/generate HTTP/1.1\r\nHost: 127.0.0.1:11434\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
        payload.len(),
        payload
    );
    socket
        .set_write_timeout(Some(Duration::from_secs(3)))
        .map_err(|_| FAILURE)?;
    socket.write_all(req.as_bytes()).map_err(|_| FAILURE)?;
    let mut response = Vec::new();
    let mut buf = [0u8; 4096];
    let start = Instant::now();
    loop {
        let remaining = Duration::from_secs(60)
            .checked_sub(start.elapsed())
            .ok_or(FAILURE)?;
        socket
            .set_read_timeout(Some(remaining))
            .map_err(|_| FAILURE)?;
        let n = socket.read(&mut buf).map_err(|_| FAILURE)?;
        if n == 0 {
            break;
        }
        if response.len() + n > 128 * 1024 {
            return Err(FAILURE.into());
        }
        response.extend_from_slice(&buf[..n]);
    }
    let (head, body) = std::str::from_utf8(&response)
        .map_err(|_| FAILURE)?
        .split_once("\r\n\r\n")
        .ok_or(FAILURE)?;
    let mut lines = head.lines();
    if !matches!(lines.next(), Some("HTTP/1.1 200 OK" | "HTTP/1.0 200 OK")) {
        return Err(FAILURE.into());
    }
    let mut length = None;
    for line in lines {
        let (key, val) = line.split_once(':').ok_or(FAILURE)?;
        if key.eq_ignore_ascii_case("transfer-encoding") {
            return Err(FAILURE.into());
        }
        if key.eq_ignore_ascii_case("content-length") {
            if length.is_some() {
                return Err(FAILURE.into());
            }
            length = Some(val.trim().parse::<usize>().map_err(|_| FAILURE)?);
        }
    }
    if length != Some(body.len()) {
        return Err(FAILURE.into());
    }
    let v: Value = serde_json::from_str(body).map_err(|_| FAILURE)?;
    if v["done"] != true || v["response"].as_str().is_none_or(|s| s.trim().is_empty()) {
        return Err(FAILURE.into());
    }
    Ok(json!({"provider":"ollama","model":model,"suggestion":v["response"]}))
}

pub fn ai(args: &[String]) -> Result<Value> {
    let [consent, action, model] = args else {
        return Err("ai --consent ACTION LOCAL_MODEL < selected.txt".into());
    };
    if consent != "--consent"
        || model.is_empty()
        || model.len() > 100
        || !model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.-:".contains(&b))
        || model.to_ascii_lowercase().contains("cloud")
    {
        return Err("explicit consent and local model required".into());
    }
    let instruction = match action.as_str() {
        "rewrite" => {
            "Rewrite this social post clearly in the original language. Return only the revised text."
        }
        "summarize" => "Summarize this text in its original language.",
        "arabic" => "Translate into natural Arabic. Preserve links and names.",
        "english" => "Translate into natural English. Preserve links and names.",
        "hashtags" => "Suggest up to five relevant hashtags in the language of this post.",
        "review" => "Review clarity and accessibility. List actionable edits.",
        "thread" => "Split this content into a short numbered thread, preserving its language.",
        "ideas" => "Suggest three social campaign ideas based on this brief.",
        _ => return Err("unknown AI action".into()),
    };
    let mut text = String::new();
    std::io::stdin()
        .take(16_385)
        .read_to_string(&mut text)
        .map_err(|_| "invalid text")?;
    if text.trim().is_empty() || text.len() > 16_384 {
        return Err("invalid text".into());
    }
    let address = SocketAddr::from(([127, 0, 0, 1], 11434));
    let socket = TcpStream::connect_timeout(&address, Duration::from_secs(2))
        .map_err(|_| "local provider unavailable")?;
    generate(socket, model, instruction, &text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    #[test]
    fn explicit_consent_only() {
        for flag in ["", "--yes", "--remote"] {
            assert!(ai(&[flag.into(), "rewrite".into(), "test".into()]).is_err());
        }
        assert!(ai(&["--consent".into(), "rewrite".into(), "test:cloud".into()]).is_err());
    }
    #[test]
    fn synthetic_provider() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let mock = thread::spawn(move || {
            let (mut conn, _) = listener.accept().unwrap();
            conn.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
            let mut bytes = Vec::new();
            let mut b = [0u8; 1024];
            loop {
                let n = conn.read(&mut b).unwrap();
                assert_ne!(n, 0);
                bytes.extend_from_slice(&b[..n]);
                if bytes.ends_with(b"}") {
                    break;
                }
            }
            let raw = String::from_utf8(bytes).unwrap();
            let (head, body) = raw.split_once("\r\n\r\n").unwrap();
            assert!(head.starts_with("POST /api/generate HTTP/1.1"));
            let v: Value = serde_json::from_str(body).unwrap();
            assert_eq!(v["prompt"], "اختبار");
            assert_eq!(v["stream"], false);
            let answer = r#"{"response":"fixture","done":true}"#;
            write!(
                conn,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{answer}",
                answer.len()
            )
            .unwrap();
        });
        let answer = generate(client, "local", "test", "اختبار").unwrap();
        assert_eq!(answer["suggestion"], "fixture");
        mock.join().unwrap();
    }
}
