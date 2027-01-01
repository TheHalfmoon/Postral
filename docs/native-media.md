# Local PNG processing on Ubuntu

The optional `postral-image` executable reads a single static PNG and produces either a PNG or a lossless WebP preview. Local scripts can use its JSON response to verify the exported dimensions. The existing [FFmpeg commands](local-api.md#media-processing) remain available for video and other formats. The image worker has no database, desktop, server, browser, provider or network integration.

## Build and use

Use a private local Linux directory. From the repository root on x86-64 Ubuntu, with Rust 1.97.1, GCC, Python 3.11+, pkg-config, the libpng16 and zlib development packages and the libwebp.so.7 runtime available, run the following. The check also uses rustfmt. No Cargo download or system installation occurs.

```bash
umask 077
work=$(mktemp -d)
bash native/media/check.sh
bash native/media/build.sh "$work/postral-image"
"$work/postral-image" probe native/icons/icon.png
"$work/postral-image" png native/icons/icon.png "$work/icon-128.png" 128
"$work/postral-image" webp native/icons/icon.png "$work/icon.webp"
```

The build refuses to replace an existing executable. Choose a persistent private output directory for a retained binary. The examples use a temporary directory. On WSL use the Linux filesystem for the output so that the kernel can enforce private modes and hard links.

`probe INPUT` fully decodes the PNG. It returns `width`, `height`, `codec` and a null `durationSeconds`. The two export modes take `INPUT NEW_OUTPUT [MAX_EDGE]` and require the matching lowercase extension `.png` or `.webp`. They return input dimensions and codec alongside `outputWidth`, `outputHeight`, `outputCodec` and `bytes`. Success produces one JSON line and exit status zero. Errors go to stderr with a failing exit status. Output paths stay under operator control and are omitted from responses. Always inspect the destination after an interrupted call.

## Processing contract

- The maximum edge defaults to 640 and can range from 1 through 2048. Small images retain their size. The shorter edge rounds to the nearest pixel, with a minimum of one. Rust computes area-weighted coverage in encoded color space with premultiplied alpha. This reduces visible fringes from transparent pixels.
- The worker checks the PNG signature, bounds, chunk names, checksums, critical structure and animation markers. It discards ancillary chunks except for standard gamma, color-space, chromaticity and transparency information. libpng checks the decoded pixel stream. PNG input is limited to 16 MiB, 4,096 chunks, 8,192 per edge and 16,777,216 pixels. Animated PNGs fail. The final encoded file is limited to 16 MiB. Use the existing workflow for unsupported media.
- PNG and WebP contain 8-bit RGBA-derived samples. Resizing, depth conversion, the loss of ICC and orientation metadata, and the treatment of fully transparent RGB can change an image. The simple WebP lossless API can discard invisible RGB. PNG may retain it. Keep the original. This tool offers neither archival fidelity nor a guarantee that all sensitive information has been removed.
- Use trusted regular files and private directories on local storage. The worker rejects final-component input symlinks, opens nonblocking, and checks the opened file. Intermediate directories are trusted. File contents must stay stable during the read. The worker encodes in memory, creates an exclusive mode-0600 staging file, writes and synchronizes it, and publishes it using a no-replace hard link in the same directory. It unlinks the staging name on normal success and handled failure. Other writers cannot replace an existing destination through this operation. Abrupt termination may leave a hidden `.postral-*.tmp` file. Inspect any leftovers before removal. No directory fsync or power-loss guarantee is provided.
- The CLI lowers its own soft limits to at most 384 MiB virtual address space, 15 CPU seconds and zero core dump bytes. These limits cannot bound elapsed time while waiting for I/O. The test harness adds a 20-second subprocess timeout. Use an external process supervisor when an elapsed-time limit matters. Run only as an unprivileged user. This worker has no sandbox.

## Native boundary and maintenance

`native/media/main.rs` owns buffers, input validation, scaling and file lifecycle. Foreign calls are isolated to `codec.rs` and `bridge.c`. The Rust wrapper lends valid, nonoverlapping slices synchronously. The bridge checks geometry against capacity, uses the simplified libpng API with no Rust callbacks and calls `png_image_free`. For WebP the bridge copies bounded output into the caller's buffer and releases the encoder allocation with `WebPFree`. zlib receives only a borrowed chunk slice. No native pointer escapes to a caller.

The offline build uses the installed C headers and platform ABI. No libpng or libwebp Rust binding was available in the local Linux crate cache. On a runtime-only libwebp installation, the bridge declares three scalar entry points from the public libwebp.so.7 ABI. When present, the native WebP header takes precedence. Recheck these signatures on any ABI change. The linked libraries remain system dependencies. Review exact builds, updates, notices and redistribution terms for libpng, zlib and libwebp before shipping. Other systems, packaging, third-party codec review, full media parity and release approval remain open.

See [P09 checks and measurements](../evidence/P09/native-media.md). To roll back, stop invoking the optional executable. The original media commands and profiles do not need migration.

## Local video and speech previews

Set POSTRAL_FFMPEG_DIR to an absolute trusted directory with FFmpeg and ffprobe. The Rust CLI runs `postral media preview INPUT.mp4` to create a WebM preview of the first ten seconds at up to 640 by 360, with an optional mono soundtrack. `postral media audio INPUT.mp4` extracts up to one minute of mono Opus into Ogg. MOV inputs are accepted with supported codecs. The selected build needs libvpx and libopus.

The CLI streams bytes through pipes and creates a unique sibling only after encoding. It refuses inputs over 64 MiB, derivatives over 1 MiB and inputs longer than ten minutes. Large or complex clips can fail the ten second codec deadline. Output JSON describes the source and gives the new file path. Treat the derivative as private. No upload or model invocation follows. The [qualification script](../tools/test-agents.mjs) decodes the outputs and checks malformed and silent inputs, frame counts, audio, metadata stripping and unchanged source bytes.
