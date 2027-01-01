# RC3 acceptance evidence

This record extends the [review](rc3-review.md). The [commercial matrix](matrix.json), [original register](../master-plan-v1/register.json) and [execution queue](execution.jsonl) keep independent scope. No live account, payment or deployment was used.

## Publishing and clipping boundaries

[Paired browser, API, PostgreSQL and worker run](https://github.com/TheHalfmoon/Postral/actions/runs/53185722278) at [85291d12](https://github.com/TheHalfmoon/Postral/commit/85291d12) reproduced a Listmonk inline image, attached Instagram and Pinterest images and the Arabic alt text case. Google Business rejected multiple images with no writes. See [request assertions](../../commercial/stack/channel_pair.cjs), [worker and persistence assertions](../../commercial/stack/channel_pair.py) and [sanitized records](../../evidence/P05/paired.json). PR-FUNC-1620 qualifies for its narrow payload comparison. Approval and provider acceptance of actual posts remain external. Original social link consent was exercised on Threads. Additional channels used synthetic seeded grants.

The [redirect exercise](../../commercial/stack/paired-origin.cjs) placed a loopback HTTP 307 behind the recording endpoint. Native fetch followed it in the reference, which returned true. Postral returned false and the second listener path received no request. No real event subscriber, DNS routing or external sink was exercised.

## Customer application

[Browser run with isolated customers](https://github.com/TheHalfmoon/Postral/actions/runs/53185524915) produced 24 captures across six screens, English and Arabic, at 375 and 1366 pixels. Two unedited viewports are retained here. The proposed monthly plan is compared with the current workspace usage without creating a charge. Annual pricing remains unavailable.

[Arabic pricing at 375 pixels](../../evidence/P20/rc3-ar-375-pricing.png) · [English plan comparison at 1366 pixels](../../evidence/P20/rc3-en-1366-workspace.png)

## Feed controls

The [paired test](https://github.com/TheHalfmoon/Postral/actions/runs/53185482932) preserved the original hourly timer and pause. Postral additionally passed migration twice, invalid intervals, a foreign edit denial, 15 to 45 minute rescheduling, a legacy edit, pause, resume and removal. [Workflow](../../apps/orchestrator/src/workflows/autopost.workflow.ts) · [HTTP and timer checks](../../commercial/stack/boundaries.py). No strict match for the new interval control because the pinned original has no such field.

Apply [the additive SQL](../../commercial/stack/feed-interval.sql) before upgrading existing databases. Deploy workers with the new signal handler before clients set intervals. Already sleeping legacy runs may finish one hourly wait before the new interval takes effect. Pause and resume an affected feed for immediate adoption. A downgrade should retain the column and restore the hourly schedule before retiring the signal handler. [Schema comparison](../pg-roundtrip.md) builds each database from its own schema.

## Internal issuer and availability

[Hosted PostgreSQL exercise](https://github.com/TheHalfmoon/Postral/actions/runs/53185662694) accepted signed internal fixture events, rejected statement drift and verified the owner could download exactly the invoice and receipt bytes that the independent statement described. The [issuer](../../commercial/payment/issuer.cjs) and [test](../../commercial/payment/issuer-test.cjs) did not contact a merchant. Real statements, taxes, pricing decisions, settlement and sandbox reconciliation remain open.

[Cloud run](https://github.com/TheHalfmoon/Postral/actions/runs/53185118917) exercised four clients across two separate organizations on one Ubuntu runner for 120.04 seconds. [Driver](../../commercial/stack/check.py) verified each active client read before, during and after a 4.3 second worker recovery drill. Of 1,868 successful reads, 934 calendar reads had p95 10.84 ms and 934 profile reads had p95 10.48 ms. Backend CPU time was 11.96 seconds, database size grew 81,920 bytes and the upload directory grew zero bytes. No claim of cross-host availability, sustained production capacity or recovery from region loss.

## Native media

[Restored public source](https://github.com/TheHalfmoon/Postral/actions/runs/53186473394) built the Rust CLI on Linux and exercised [the media code](../../native/src/media.rs) through [independent FFmpeg fixtures and ffprobe inspection](../../tools/test-agents.mjs). A 12-second source produced a ten-second, 150-frame 640 by 320 VP8 preview with mono Opus and a separate 48 kHz mono Opus file. A silent video produced a preview and refused audio extraction. Malformed inputs and incompatible image inputs left the directory unchanged. The source digest was unchanged and the synthetic title was absent from the derivatives. A separate thumbnail probe verified 800 by 400 to 640 by 320. The [additional independent decode](https://github.com/TheHalfmoon/Postral/actions/runs/53187062760) checked every frame timestamp in silent and audible previews, both PNG thumbnails, signatures and source hashes. All four commands rejected malformed files, an image renamed as MP4 and a sparse file one byte above 64 MiB. No partial file or changed input survived. These checks cover optional CLI commands with installed codecs. They do not qualify packaging or delivery through a native provider.
