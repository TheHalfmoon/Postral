//! Only this module calls foreign code. Functions are synchronous, borrow
//! non-overlapping slices and never transfer ownership or retain a pointer.
use super::{Image, Result, buffer};
use std::ffi::c_int;

unsafe extern "C" {
    fn pm_start() -> c_int;
    fn pm_input_flags() -> c_int;
    fn pm_crc(data: *const u8, len: usize) -> u32;
    fn pm_decode(png: *const u8, len: usize, w: u32, h: u32, rgba: *mut u8, cap: usize) -> c_int;
    fn pm_encode(
        rgba: *const u8,
        len: usize,
        w: u32,
        h: u32,
        out: *mut u8,
        cap: usize,
        webp: c_int,
    ) -> usize;
}

pub fn initialize() -> Result<i32> {
    // SAFETY: these take no pointers and only reduce this CLI's resource limits.
    if unsafe { pm_start() } == 0 {
        return Err("cannot initialize codec limits");
    }
    Ok(unsafe { pm_input_flags() })
}

pub fn checksum(data: &[u8]) -> u32 {
    // SAFETY: the slice remains readable for the entire synchronous call.
    unsafe { pm_crc(data.as_ptr(), data.len()) }
}

pub fn decode(png: &[u8], w: usize, h: usize) -> Result<Image> {
    if !(1..=8192).contains(&w) || !(1..=8192).contains(&h) || w * h > 16 * 1024 * 1024 {
        return Err("invalid image dimensions");
    }
    let mut pixels = buffer(w * h * 4)?;
    // SAFETY: the C bridge verifies the expected dimensions and exact output
    // size before decoding. Neither slice can be reallocated during this call.
    let ok = unsafe {
        pm_decode(
            png.as_ptr(),
            png.len(),
            w as u32,
            h as u32,
            pixels.as_mut_ptr(),
            pixels.len(),
        )
    };
    if ok == 0 {
        return Err("libpng decode failed");
    }
    Ok(Image { w, h, pixels })
}

pub fn encode(image: &Image, webp: bool) -> Result<Vec<u8>> {
    let mut out = buffer((image.pixels.len() * 2 + 65536).min(16 * 1024 * 1024))?;
    // SAFETY: the C bridge rejects mismatched dimensions, writes at most
    // out.len() bytes, and releases any library-owned allocation itself.
    let size = unsafe {
        pm_encode(
            image.pixels.as_ptr(),
            image.pixels.len(),
            image.w as u32,
            image.h as u32,
            out.as_mut_ptr(),
            out.len(),
            webp.into(),
        )
    };
    if size == 0 || size > out.len() {
        return Err("encoding failed or output exceeds limit");
    }
    out.truncate(size);
    Ok(out)
}
