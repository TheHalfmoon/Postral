# Native local interface qualification

Windows x64 · 30 December 2026 · Private engineering slice · PARTIAL

P09, P16 and P17 share this transcript. No provider account, social posting, production database, external AI request or code publication was used. The executable came from the core team's native debug build.

## File-level work record

| Order | Implementation | Checks | Fallback |
|---|---|---|---|
| P09 | native/src/media.rs | tools/test-agents.mjs supplies generated still image and fast-start MPEG-4 video to installed FFmpeg tools | Unset POSTRAL_FFMPEG_DIR. Preserve original files. |
| P16 | native/src/media.rs | Unit tests reject missing consent and cloud model names, then exercise a synthetic loopback responder | Skip the optional command. No database write occurs. |
| P17 | native/src/agents.rs, packages/local-sdk/index.ts, docs/local-api.md | tools/test-agents.mjs uses disposable SQLite and MCP over real child stdio | Stop the granted processes, remove their launch permissions and preserve audit history. |

## Reproduction

Use the repository TypeScript 5.5.4 and Node types 18.16.9 from the frozen install. Review the separate Gyan FFmpeg installation before assigning the environment variable. The test generates a disposable directory under evidence/P17 and removes its inputs and outputs. Keep full failure output on any future regression.

```powershell
$node = 'D:/Postral-work/node_modules/node-win-x64/bin/node.exe'
& $node node_modules/typescript/bin/tsc -p packages/local-sdk
$env:POSTRAL_FFMPEG_DIR = Split-Path -Parent (Get-Command ffmpeg).Source
& $node tools/test-agents.mjs D:/Postral-work/target/debug/postral.exe
```

The type-check returned zero. The following native integration transcript returned zero. A separate run with Node 24.19.0 passed against the same executable and codec hashes.

```text
{"runtime":"v22.24.0","os":"win32","arch":"x64","sha256":"2a46df3e3847c0e741fe4d739c2fa5bdee87642692c081bde4a52776acaeaa1f"}
PASS SDK, MCP initialization, scope, write allow/deny, no-id no-op, idempotency, audit, revocation, pagination, AI disabled
{"ffmpeg":"09948d4cdd0650da6ff5a87577469f2a218dc2615ae379f8f734d24c49de0f73","ffprobe":"a6618e99bb58869ded3c6f37b53aa1a8d701c3591dbb7b5b317d47369c112be2"}
PASS FFmpeg PNG and MP4 dimensions, duration, thumbnail resize, original integrity, unique outputs, malformed input and no partials
```

The core team's `cargo test --offline --locked -j 2` run in native reported both adapter tests passing.

```text
test media::tests::explicit_consent_only ... ok
test media::tests::synthetic_provider ... ok
```

## Limits

- MCP tests use synthetic clients, one scope per child, 21 in-scope posts and one separate brand. Revoke by ending the granted process. One committed mutation produces one event, with no actor attribution or read and denial log.
- The selected Gyan FFmpeg 8.1.1 installation was external. Licensing, packaging, total memory constraints, benchmark comparisons, malformed corpus testing and non-Windows builds remain open.
- Local AI tests check the request and returned suggestion against a synthetic response. No actual model, output quality or daemon privacy policy was evaluated.
- Client-specific integrations, Montral and Ecra, webhooks, server parity, independent security review and public distribution remain unqualified. P14 and other portfolio dependencies still require their own evidence.
