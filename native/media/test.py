"""Synthetic, offline Linux CLI acceptance checks. No image framework required."""
import ctypes as c
import hashlib
import json
import os
from pathlib import Path
import resource
import statistics
import struct
import subprocess
import sys
import tempfile
import time
import zlib

EXE = Path(sys.argv[1]).resolve()
SIGNATURE = b"\x89PNG\r\n\x1a\n"
WEBP = c.CDLL("libwebp.so.7")
WEBP.WebPDecodeRGBAInto.argtypes = [c.c_char_p, c.c_size_t, c.c_void_p, c.c_size_t, c.c_int]
WEBP.WebPDecodeRGBAInto.restype = c.c_void_p


def chunk(name, data):
    return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))


def png(w, h, line, *, metadata=b"", packed=None, color=6):
    header = struct.pack(">IIBBBBB", w, h, 8, color, 0, 0, 0)
    if packed is None:
        packed = zlib.compress((b"\0" + line) * h)
    return (SIGNATURE + chunk(b"IHDR", header) + metadata +
            chunk(b"IDAT", packed) + chunk(b"IEND", b""))


def pixels(data, w, h):
    # Independent 8-bit RGBA PNG reader for our own *small* outputs only.
    assert data[:8] == SIGNATURE
    pos, packed = 8, b""
    while pos < len(data):
        n, name = struct.unpack_from(">I4s", data, pos)
        raw = data[pos + 8:pos + 8 + n]
        assert data[pos:pos + n + 12] == chunk(name, raw)
        if name == b"IHDR":
            assert raw == struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
        if name == b"IDAT":
            packed += raw
        pos += n + 12
    assert name == b"IEND"
    scan = zlib.decompress(packed)
    stride = w * 4
    assert len(scan) == h * (stride + 1)
    result, last = bytearray(), bytes(stride)
    for at in range(0, len(scan), stride + 1):
        row = bytearray()
        for i, value in enumerate(scan[at + 1:at + 1 + stride]):
            a = row[i-4] if i >= 4 else 0
            b = last[i]
            corner = last[i-4] if i >= 4 else 0
            p = a + b - corner
            paeth = min((a, b, corner), key=lambda x: abs(x - p))
            base = (0, a, b, (a + b) // 2, paeth)[scan[at]]
            row.append((base + value) % 256)
        result.extend(row)
        last = row
    return bytes(result)


def decode_webp(data, w, h):
    assert data.startswith(b"RIFF") and data[8:16] == b"WEBPVP8L"
    out = c.create_string_buffer(w * h * 4)
    assert WEBP.WebPDecodeRGBAInto(data, len(data), out, len(out), w * 4)
    return out.raw


def invoke(*args, error=None, **kwargs):
    run = subprocess.run([EXE, *map(str, args)], capture_output=True, timeout=20, **kwargs)
    assert not list(Path(".").glob(".postral-*.tmp")), "unremoved staging file"
    if error is not None:
        assert run.returncode == 1 and not run.stdout, run
        assert error in run.stderr.decode(), run
        return
    assert run.returncode == 0 and not run.stderr, run
    return json.loads(run.stdout)


def check():
    src = Path("لوحة 01.png")
    red = bytes([255, 0, 0, 255])
    green = bytes([0, 255, 0, 255])
    invisible = bytes([0, 0, 255, 0])
    sample = png(2, 1, red + invisible, metadata=chunk(b"tEXt", b"Comment\0private-test"))
    src.write_bytes(sample)
    assert invoke("probe", src) == dict(width=2, height=1, codec="png", durationSeconds=None)
    invoke("png", src, "clean.png")
    clean = Path("clean.png").read_bytes()
    assert b"private-test" not in clean
    assert pixels(clean, 2, 1) == red + invisible
    assert Path("clean.png").stat().st_mode & 0o777 == 0o600
    for kind, decode in (("png", pixels), ("webp", decode_webp)):
        out = Path("small." + kind)
        second = Path("again." + kind)
        info = invoke(kind, src, out, 1)
        assert info["outputCodec"] == kind and info["bytes"] == out.stat().st_size
        assert (info["outputWidth"], info["outputHeight"]) == (1, 1)
        assert decode(out.read_bytes(), 1, 1) == bytes([255, 0, 0, 128])
        invoke(kind, src, second, 1)
        assert out.read_bytes() == second.read_bytes()
        print(kind, "thumbnail SHA256", hashlib.sha256(out.read_bytes()).hexdigest())
    assert src.read_bytes() == sample
    # Non-integer coverage, palette conversion and tall, narrow aspect ratio.
    Path("ratio.png").write_bytes(png(3, 1, red + green + red))
    invoke("png", "ratio.png", "two.png", 2)
    assert pixels(Path("two.png").read_bytes(), 2, 1) == bytes([170, 85, 0, 255]) * 2
    palette = chunk(b"PLTE", red[:3] + green[:3]) + chunk(b"tRNS", b"\xff\x80")
    Path("palette.png").write_bytes(png(2, 1, b"\x00\x01", metadata=palette, color=3))
    invoke("png", "palette.png", "rgba.png")
    assert pixels(Path("rgba.png").read_bytes(), 2, 1) == red + green[:3] + b"\x80"
    Path("tall.png").write_bytes(png(1, 8192, red))
    invoke("png", "tall.png", "strip.png")
    assert pixels(Path("strip.png").read_bytes(), 1, 640) == red * 640
    print("PASS pixel values, no upscaling, alpha, fractional sampling, palette, metadata, repeatability")
    for bad, msg in [
        (b"", "size"), (b"foreign", "PNG input"), (sample[:-1], "truncated"),
        (sample + b"extra", "invalid PNG end"), (sample[:-1] + b"\0", "checksum"),
        (png(8193, 1, b""), "dimensions"), (png(8192, 8192, b"", packed=b""), "dimensions"),
        (png(1, 1, red, metadata=chunk(b"acTL", b"\0"*8)), "animated"),
        (png(1, 1, red, metadata=chunk(b"tEXt", b"A\0B")*4096), "too many"),
        (png(1, 1, red, packed=b"invalid zlib data"), "libpng decode failed"),
        (png(2, 2, b"", packed=zlib.compress(b"\0")), "libpng decode failed"),
    ]:
        Path("bad.png").write_bytes(bad)
        invoke("png", "bad.png", "failed.png", error=msg)
        assert not Path("failed.png").exists()
    with open("bad.png", "wb") as f:
        f.truncate(16*1024*1024+1)
    invoke("probe", "bad.png", error="size")
    for edge in [0, 2049, -1, "invalid"]:
        invoke("png", src, "failed.png", edge, error="maximum edge")
    invoke("png", src, "wrong.webp", error="extension")
    print("PASS byte, pixel, edge and chunk limits, bad CRC, truncation, APNG, libpng decode errors")
    Path("link.png").symlink_to(src)
    os.mkfifo("pipe.png")
    for name in ["link.png", "pipe.png", ".", "missing.png"]:
        invoke("probe", name, error="regular input")
    for name in [src, "link.png", "clean.png"]:
        invoke("png", src, name, error="exists")
    assert Path("link.png").is_symlink() and src.read_bytes() == sample
    assert Path("clean.png").read_bytes() == clean
    invoke("png", src, "missing/new.png", error="cannot create")
    invoke("png", src, "partial.png", error="write failed",
           preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_FSIZE, (10, 10)),
           restore_signals=False)
    assert not Path("partial.png").exists()
    print("PASS source preservation, private mode, no overwrite, symlink and FIFO rejection, short-write cleanup")


def benchmark():
    fixture = Path("bench.png")
    row = bytes([220, 110, 20, 255, 60, 123, 200, 255]) * 960
    fixture.write_bytes(png(1920, 1080, row))
    for kind in ("png", "webp"):
        output = Path("bench-out." + kind)
        samples = []
        for _ in range(6):
            start = time.perf_counter()
            info = invoke(kind, fixture, output, 640)
            samples.append((time.perf_counter() - start) * 1000)
            assert (info["outputWidth"], info["outputHeight"]) == (640, 360)
            output.unlink()
        print(kind, "1920x1080 -> 640x360 median of 5 after warmup:",
              round(statistics.median(samples[1:]), 2), "ms,", info["bytes"], "bytes")
    print("largest child peak RSS KiB:", resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Python assertions required")
    print("libwebp encoder version:", hex(WEBP.WebPGetEncoderVersion()))
    with tempfile.TemporaryDirectory() as scratch, __import__("contextlib").chdir(scratch):
        check()
        benchmark()
