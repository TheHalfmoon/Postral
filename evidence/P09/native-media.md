# P09 · Native image worker · PARTIAL

This private check exercised a separate Linux CLI under Ubuntu WSL x86-64. It used synthetic PNG fixtures, a disposable working directory and the existing 256 × 256 Postral icon. The parent native crate, CLI, database and FFmpeg workflow are unchanged. See [usage and limits](../../docs/native-media.md).

| Work | Files | Verification |
|---|---|---|
| Bounds, PNG preflight, alpha-aware area sampling, output lifecycle | native/media/main.rs | Pixel tests, malformed inputs, file collision and short-write tests |
| Native ABI and resource ownership | native/media/codec.rs and bridge.c | Real libpng, zlib and WebP, independent output decoding and handled failure paths |
| Isolated build and checks | native/media/build.sh, check.sh and test.py | Rustfmt, warnings as errors, dynamic dependency names, CLI subprocess checks, synthetic timings |

From the repository root run `bash native/media/check.sh` in Ubuntu. The run returned zero. This is the console output with the temporary build directory omitted.

```text
Linux x86_64
rustc 1.97.1 (8bab26f4f 2026-07-14)
cc (Ubuntu 15.2.0-16ubuntu1) 15.2.0
Python 3.14.4
1.6.57
1.3.1
abbeb713c9aceab6650e4ffe5362b0d68ed005872cafa5406d4dfb1c9173bdc2  postral-image
libpng16.so.16
libz.so.1
libwebp.so.7
{"width":256,"height":256,"codec":"png","durationSeconds":null}
libwebp encoder version: 0x10500
png thumbnail SHA256 718a3701b6f73048187dc4943269b00a2b5f1893b1185b104b5aa9a105ad1d9c
webp thumbnail SHA256 810ec61c66c725b10b7e76cec64c7ffb57dcdeedae6b6c294fbfa76f1d9eca9e
PASS pixel values, no upscaling, alpha, fractional sampling, palette, metadata, repeatability
PASS byte, pixel, edge and chunk limits, bad CRC, truncation, APNG, libpng decode errors
PASS source preservation, private mode, no overwrite, symlink and FIFO rejection, short-write cleanup
png 1920x1080 -> 640x360 median of 5 after warmup: 83.98 ms, 1781 bytes
webp 1920x1080 -> 640x360 median of 5 after warmup: 45.34 ms, 58 bytes
largest child peak RSS KiB: 29968
```

libpng 1.6.57, zlib 1.3.1 and libwebp 1.5.0 were linked dynamically. Two separate exports of each small fixture had identical bytes per format. PNG validation used Python zlib and a small scanline reader. The WebP test decoded the output into an independently allocated buffer via the system WebP decoder. The transparent two-pixel fixture reduced to red with alpha 128. Two checksum-valid PNG containers with invalid compressed data reached libpng and failed cleanly. The forced file-size limit stopped a staged output at ten bytes without leaving a partial destination or staging file.

The timings include subprocess startup, decoding, scaling, encoding and local file synchronization. The fixture repeats two opaque colors and is extremely compressible. The reported peak RSS is the largest child observation across the Python run. These figures do not represent a photographic workload, a comparison against FFmpeg, a general memory ceiling, leak analysis or a release gate. Additional coverage is needed for Windows, macOS, color fidelity, resource stress, native sanitizer testing, third-party licenses, and broader file corpora.
