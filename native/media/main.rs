//! Standalone single-file Linux image worker. No service or database access.
#![deny(unsafe_code)]
#[allow(unsafe_code)]
mod codec;
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::unix::fs::OpenOptionsExt,
    path::Path,
    process::ExitCode,
};

type Result<T> = std::result::Result<T, &'static str>;
const MAX_INPUT: usize = 16 * 1024 * 1024;
const HELP: &str = "postral-image probe INPUT.png\npostral-image png INPUT.png NEW.png [MAX_EDGE]\npostral-image webp INPUT.png NEW.webp [MAX_EDGE]\nMAX_EDGE is 1..2048, default 640. No upscaling.";

struct Image {
    w: usize,
    h: usize,
    pixels: Vec<u8>,
}

fn buffer(size: usize) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    bytes
        .try_reserve_exact(size)
        .map_err(|_| "allocation failed")?;
    bytes.resize(size, 0);
    Ok(bytes)
}

fn read_input(path: &Path, flags: i32) -> Result<Vec<u8>> {
    if !fs::symlink_metadata(path).is_ok_and(|m| m.is_file()) {
        return Err("regular input file required");
    }
    let mut file = OpenOptions::new()
        .read(true)
        .custom_flags(flags)
        .open(path)
        .map_err(|_| "input unavailable")?;
    let meta = file.metadata().map_err(|_| "input unavailable")?;
    if !meta.is_file() || !(1..=MAX_INPUT as u64).contains(&meta.len()) {
        return Err("invalid input size");
    }
    let mut data = buffer(meta.len() as usize)?;
    file.read_exact(&mut data)
        .map_err(|_| "input read failed")?;
    if !matches!(file.read(&mut [0]), Ok(0)) {
        return Err("input changed");
    }
    Ok(data)
}

fn number(b: &[u8]) -> u32 {
    u32::from_be_bytes([b[0], b[1], b[2], b[3]])
}

// Retain only pixels and required color information. Check all chunks,
// including discarded metadata, before passing the compact stream to libpng.
fn parse_png(mut data: Vec<u8>) -> Result<Image> {
    if !data.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("PNG input required");
    }
    let (mut at, mut end) = (8, 8);
    let (mut w, mut h) = (0, 0);
    let mut idat = false;
    let mut closed = false;
    for index in 0..4096 {
        let rest = &data[at..];
        if rest.len() < 12 {
            return Err("truncated PNG");
        }
        let size = number(rest) as usize;
        if size > rest.len() - 12 {
            return Err("truncated PNG");
        }
        let kind = &rest[4..8];
        if !kind.iter().all(u8::is_ascii_alphabetic) || !kind[2].is_ascii_uppercase() {
            return Err("invalid PNG chunk name");
        }
        if codec::checksum(&rest[4..8 + size]) != number(&rest[8 + size..]) {
            return Err("PNG checksum mismatch");
        }
        if index == 0 && kind != b"IHDR" {
            return Err("missing PNG header");
        }
        if idat && kind != b"IDAT" {
            closed = true;
        }
        let last = kind == b"IEND";
        let keep = match kind {
            b"IHDR" => {
                if index != 0 || size != 13 {
                    return Err("invalid PNG header");
                }
                w = number(&rest[8..]) as usize;
                h = number(&rest[12..]) as usize;
                true
            }
            b"IDAT" => {
                if closed {
                    return Err("nonconsecutive PNG data");
                }
                idat = true;
                true
            }
            b"IEND" => {
                if !idat || size != 0 || rest.len() != 12 {
                    return Err("invalid PNG end");
                }
                true
            }
            b"acTL" | b"fcTL" | b"fdAT" => return Err("animated PNG unsupported"),
            b"PLTE" | b"tRNS" | b"gAMA" | b"sRGB" | b"cHRM" => {
                if idat || size > 768 {
                    return Err("invalid PNG color chunk");
                }
                true
            }
            _ if kind[0].is_ascii_uppercase() => return Err("unsupported critical PNG chunk"),
            _ => false,
        };
        let next = at + size + 12;
        if keep {
            data.copy_within(at..next, end);
            end += size + 12;
        }
        if last {
            return codec::decode(&data[..end], w, h);
        }
        at = next;
    }
    Err("too many PNG chunks")
}

// Integer box filter in encoded color space. Area weights account for
// fractional source-pixel coverage. Premultiplication prevents transparent
// neighbors from contributing color to the visible edge.
fn fit(image: Image, limit: usize) -> Result<Image> {
    let largest = image.w.max(image.h);
    if largest <= limit {
        return Ok(image);
    }
    let scale = |n: usize| ((n * limit + largest / 2) / largest).max(1);
    let (w, h) = (scale(image.w), scale(image.h));
    let mut pixels = buffer(w * h * 4)?;
    let area = (image.w * image.h) as u64;
    for y in 0..h {
        let (top, bottom) = (y * image.h, (y + 1) * image.h);
        for x in 0..w {
            let (left, right) = (x * image.w, (x + 1) * image.w);
            let mut rgb = [0u64; 3];
            let mut alpha = 0u64;
            for sy in top / h..bottom.div_ceil(h) {
                let dy = bottom.min((sy + 1) * h) - top.max(sy * h);
                for sx in left / w..right.div_ceil(w) {
                    let dx = right.min((sx + 1) * w) - left.max(sx * w);
                    let start = (sy * image.w + sx) * 4;
                    let px = &image.pixels[start..start + 4];
                    let weighted = (dx * dy) as u64 * px[3] as u64;
                    alpha += weighted;
                    for i in 0..3 {
                        rgb[i] += weighted * px[i] as u64;
                    }
                }
            }
            let start = (y * w + x) * 4;
            pixels[start + 3] = ((alpha + area / 2) / area) as u8;
            if pixels[start + 3] != 0 {
                for i in 0..3 {
                    pixels[start + i] = ((rgb[i] + alpha / 2) / alpha) as u8;
                }
            }
        }
    }
    Ok(Image { w, h, pixels })
}

// Publish a fully written file with a single no-replace hard link. The
// operator must control the local output directory throughout the operation.
fn publish(dest: &Path, bytes: &[u8]) -> Result<()> {
    let mut nonce = [0; 16];
    File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut nonce))
        .map_err(|_| "temporary name unavailable")?;
    let temp = dest.with_file_name(format!(".postral-{:032x}.tmp", u128::from_ne_bytes(nonce)));
    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(&temp)
        .map_err(|_| "cannot create output")?;
    let written = file.write_all(bytes).and_then(|_| file.sync_all());
    drop(file);
    let result = written
        .map_err(|_| "output write failed")
        .and_then(|_| fs::hard_link(&temp, dest).map_err(|_| "output exists or cannot publish"));
    fs::remove_file(&temp).map_err(|_| "check output directory for staging file")?;
    result
}

fn run() -> Result<()> {
    let flags = codec::initialize()?;
    let args: Vec<_> = env::args_os().skip(1).collect();
    let (source, output) = match &args[..] {
        [help] if help == "--help" => {
            println!("{HELP}");
            return Ok(());
        }
        [probe, input] if probe == "probe" => (input, None),
        [mode, input, dest, tail @ ..] if (mode == "png" || mode == "webp") && tail.len() <= 1 => {
            let path = Path::new(dest);
            if path.extension().is_none_or(|ext| ext != mode) {
                return Err("output extension must match format");
            }
            let limit = match tail {
                [] => 640,
                [s] => s
                    .to_str()
                    .and_then(|n| n.parse::<usize>().ok())
                    .filter(|n| (1..=2048).contains(n))
                    .ok_or("invalid maximum edge")?,
                _ => return Err(HELP),
            };
            (input, Some((mode == "webp", path, limit)))
        }
        _ => return Err(HELP),
    };
    let image = parse_png(read_input(Path::new(source), flags)?)?;
    let (w, h) = (image.w, image.h);
    if let Some((webp, dest, limit)) = output {
        let result = fit(image, limit)?;
        let data = codec::encode(&result, webp)?;
        publish(dest, &data)?;
        let format = if webp { "webp" } else { "png" };
        println!(
            r#"{{"width":{w},"height":{h},"codec":"png","outputWidth":{},"outputHeight":{},"outputCodec":"{format}","bytes":{}}}"#,
            result.w,
            result.h,
            data.len()
        );
    } else {
        println!(r#"{{"width":{w},"height":{h},"codec":"png","durationSeconds":null}}"#);
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
