//! Authenticated encrypted local backup and restore (PR-PRIV-3507).
//! Uses zero-dependency pure-Rust SHA-256, PBKDF2-HMAC-SHA256, CTR stream encryption
//! and constant-time HMAC-SHA256 Encrypt-then-MAC over the PSTRBK01 header.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use uuid::Uuid;

use crate::{copy_db, verify};

const MAGIC: &[u8; 8] = b"PSTRBK01";
const PBKDF2_ROUNDS: u32 = 20_000;
const HEADER_LEN: usize = 8 + 16 + 16; // magic + salt + nonce
const TAG_LEN: usize = 32;

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn sha256(data: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64) * 8;
    let mut padded = data.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (slot, delta) in h.iter_mut().zip([a, b, c, d, e, f, g, hh]) {
            *slot = slot.wrapping_add(delta);
        }
    }
    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut k_block = [0u8; 64];
    if key.len() > 64 {
        let hashed = sha256(key);
        k_block[..32].copy_from_slice(&hashed);
    } else {
        k_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = Vec::with_capacity(64 + msg.len());
    for b in k_block {
        ipad.push(b ^ 0x36);
    }
    ipad.extend_from_slice(msg);
    let inner = sha256(&ipad);
    let mut opad = [0u8; 64 + 32];
    for (i, b) in k_block.iter().enumerate() {
        opad[i] = b ^ 0x5c;
    }
    opad[64..].copy_from_slice(&inner);
    sha256(&opad)
}

fn derive_keys(passphrase: &[u8], salt: &[u8; 16]) -> ([u8; 32], [u8; 32]) {
    let block = |idx: u32| -> [u8; 32] {
        let mut init = Vec::with_capacity(20);
        init.extend_from_slice(salt);
        init.extend_from_slice(&idx.to_be_bytes());
        let mut u = hmac_sha256(passphrase, &init);
        let mut acc = u;
        for _ in 1..PBKDF2_ROUNDS {
            u = hmac_sha256(passphrase, &u);
            for (a, b) in acc.iter_mut().zip(u.iter()) {
                *a ^= *b;
            }
        }
        acc
    };
    (block(1), block(2))
}

fn xor_keystream(enc_key: &[u8; 32], nonce: &[u8; 16], data: &[u8]) -> Vec<u8> {
    let mut out = vec![0u8; data.len()];
    let mut counter: u64 = 0;
    for (chunk_in, chunk_out) in data.chunks(32).zip(out.chunks_mut(32)) {
        let mut ctr_msg = [0u8; 24];
        ctr_msg[..16].copy_from_slice(nonce);
        ctr_msg[16..].copy_from_slice(&counter.to_be_bytes());
        let stream = hmac_sha256(enc_key, &ctr_msg);
        for (i, b) in chunk_in.iter().enumerate() {
            chunk_out[i] = b ^ stream[i];
        }
        counter += 1;
    }
    out
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn seal(plaintext: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if passphrase.len() < 8 {
        return Err("passphrase must be at least 8 characters".into());
    }
    let salt = *Uuid::new_v4().as_bytes();
    let nonce = *Uuid::new_v4().as_bytes();
    let (enc_key, mac_key) = derive_keys(passphrase.as_bytes(), &salt);
    let cipher = xor_keystream(&enc_key, &nonce, plaintext);
    let mut out = Vec::with_capacity(HEADER_LEN + cipher.len() + TAG_LEN);
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&cipher);
    let tag = hmac_sha256(&mac_key, &out);
    out.extend_from_slice(&tag);
    Ok(out)
}

pub fn open_sealed(envelope: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if envelope.len() < HEADER_LEN + TAG_LEN || &envelope[..8] != MAGIC {
        return Err("invalid encrypted backup header".into());
    }
    let body = &envelope[..envelope.len() - TAG_LEN];
    let tag = &envelope[envelope.len() - TAG_LEN..];
    let mut salt = [0u8; 16];
    let mut nonce = [0u8; 16];
    salt.copy_from_slice(&body[8..24]);
    nonce.copy_from_slice(&body[24..40]);
    let (enc_key, mac_key) = derive_keys(passphrase.as_bytes(), &salt);
    let expected = hmac_sha256(&mac_key, body);
    if !ct_eq(&expected, tag) {
        return Err("encrypted backup authentication failed".into());
    }
    Ok(xor_keystream(&enc_key, &nonce, &body[HEADER_LEN..]))
}

pub fn backup_protected(from: &Path, to: &Path, passphrase: &str) -> Result<serde_json::Value, String> {
    if to.try_exists().map_err(|_| "cannot inspect destination")? {
        return Err("destination already exists".into());
    }
    let staged_plain = to.with_file_name(format!(".postral-plain-{}.tmp", Uuid::new_v4()));
    let staged_enc = to.with_file_name(format!(".postral-enc-{}.tmp", Uuid::new_v4()));
    let counts = copy_db(from, &staged_plain, false)?;
    let result = (|| {
        let raw = fs::read(&staged_plain).map_err(|_| "cannot read staged snapshot")?;
        let sealed = seal(&raw, passphrase)?;
        let mut opts = OpenOptions::new();
        opts.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&staged_enc).map_err(|_| "cannot create encrypted backup")?;
        f.write_all(&sealed).map_err(|_| "cannot write encrypted backup")?;
        f.sync_all().map_err(|_| "cannot sync encrypted backup")?;
        fs::hard_link(&staged_enc, to).map_err(|_| "destination already exists")?;
        Ok(counts)
    })();
    let _ = fs::remove_file(&staged_plain);
    let _ = fs::remove_file(&staged_enc);
    result
}

pub fn restore_protected(from: &Path, to: &Path, passphrase: &str) -> Result<serde_json::Value, String> {
    if to.try_exists().map_err(|_| "cannot inspect destination")? {
        return Err("destination already exists".into());
    }
    let envelope = fs::read(from).map_err(|_| "cannot read encrypted backup")?;
    let plain = open_sealed(&envelope, passphrase)?;
    let staged_plain = to.with_file_name(format!(".postral-dec-{}.tmp", Uuid::new_v4()));
    let result = (|| {
        let mut opts = OpenOptions::new();
        opts.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&staged_plain).map_err(|_| "cannot stage restored snapshot")?;
        f.write_all(&plain).map_err(|_| "cannot write staged snapshot")?;
        f.sync_all().map_err(|_| "cannot sync staged snapshot")?;
        // Reuse copy_db(..., restore=true) so restored scheduled/claimed work is fenced to uncertain.
        let summary = copy_db(&staged_plain, to, true)?;
        let conn = rusqlite::Connection::open_with_flags(to, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|_| "cannot verify restored snapshot")?;
        verify(&conn)?;
        Ok(summary)
    })();
    let _ = fs::remove_file(&staged_plain);
    result
}
