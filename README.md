# Postral

**Commercial Cloud engineering preview · English and العربية**

[Founder decisions](docs/commercial/founder-actions.md) · [Provider setup](docs/commercial/provider-setup.md) · [Commercial readiness](docs/commercial/readiness.md) · [Plan V2](docs/commercial/Plan.md) · [Test evidence](docs/commercial/verification.md) · [Operating procedure](docs/commercial/operations.md) · [Bilingual dashboard](docs/commercial/dashboard.html)

[RC4 results](docs/commercial/rc4-results.md) | [RC4 evidence](docs/commercial/rc4-evidence.md) | [RC3 engineering results](docs/commercial/rc3-results.md) · [Founder actions](docs/commercial/founder-actions.md) · [Individual execution queue](docs/commercial/execution.jsonl)

Cloud is the primary product. Development continues on the acquired Next, Nest, Prisma, PostgreSQL and Temporal application. Its [isolated stack check](commercial/stack/README.md) uses synthetic accounts. Customer launch, live social delivery and payment collection are on hold. The [website](marketing/README.md) runs separately with configurable application links. The [payment boundary](commercial/payment/README.md), [provider checks](commercial/providers/README.md) and [channel reports](commercial/analytics/README.md) describe tested behavior and remaining dependencies.

## Native Studio and earlier work

**Windows x64 engineering preview**

[TheHalfmoon/Postral](https://github.com/TheHalfmoon/Postral) is the sole development repository. Start with [the bilingual progress page](docs/progress.md), [the engineering report](docs/founder-report.md), [the reviewed plan](docs/master-plan-v1/Plan.md), [the progress register](docs/master-plan-v1/register.json) or [the next engineering checkpoint](docs/checkpoint.md). Open the dashboard and offline studio from a full clone or source archive to use them locally.

Organize a portfolio, prepare text, approve revisions and rehearse schedules without connecting a social account. All native deliveries are simulations. Use synthetic content. The build does not publish to X, Threads or other networks.

## Start here

- [Continuation review](docs/master-plan-v1/implementation_readiness_report.md) links the engineering decisions to the existing plan. The [paired comparison](docs/parity.md) separates source matches from tested behaviors. The [PostgreSQL exercise](docs/pg-roundtrip.md) compares persisted drafts and calendar entries across restarts.
- [Provider delivery](docs/provider-delivery.md) is a separate opt-in TypeScript interface for Mastodon text and public metrics. It can make real requests with supplied credentials. Only synthetic local endpoints were used for verification. The [SDK](docs/sdk.md) edits and schedules local revisions.
- [Image conversion](docs/native-media.md) uses Rust and C on Linux. [Load tests](docs/reliability.md) and [interruption tests](docs/interruption.md) describe synthetic workloads and recovery boundaries.
- [Windows Studio](docs/desktop.md) embeds the editor, calendar, Rust scheduler and SQLite. Choose a brand, save a draft, approve it and set a rehearsal time. Closing the window normally keeps the tray worker alive. Quit from the tray before changing installations.
- [Web studio](docs/personal-server.md) runs on a private loopback endpoint for a single owner. The owner token can access all brands in that profile.
- [Browser prototype](prototype/index.html) works offline, with browser storage separate from the desktop database. [Draft extension](extensions/local-draft/README.md) prepares JSON without browser account access.
- [Command and agent guide](docs/local-api.md) covers the CLI, scoped MCP, the TypeScript client, FFmpeg and opt-in local inference. [Migration and recovery](docs/migration-and-operations.md) describes backups, PostgreSQL and staging.
- [Master plan](docs/master-plan-v1/README.md) and [interactive engineering report](docs/master-plan-v1/dashboard.html) distinguish code, measured behavior and release readiness.
- [Founder handoff](docs/founder-report.md), [verification guide](docs/verification.md) and [Ubuntu CLI and server](docs/linux.md) cover the packaged builds and remaining checks.

## البناء المحلي

ابدأ بإنشاء علامة تجارية، ثم اكتب مسودة وراجع الحساب والوقت قبل الاعتماد والجدولة. يدعم الاستوديو توقيت الرياض والتوقيت العالمي. هذه نسخة هندسية للمحاكاة فقط، ولا تنشر على المنصات الاجتماعية. استخدم بيانات تجريبية لأن ملفات العمل والنسخ الاحتياطية غير مشفّرة. تبقى المهام قيد التشغيل عند إغلاق النافذة إذا كانت أيقونة التطبيق ظاهرة بجانب الساعة. لا يعمل المجدول عند إيقاف الجهاز.

## Verification

The [manual build checks](https://github.com/TheHalfmoon/Postral/actions/workflows/engineering.yml) use read-only repository access on standard public GitHub runners. The workflow builds and tests the native core and local service, compiles the desktop on Windows and macOS and exercises the Windows installer build. After all checks succeed on a runner, it retains an unsigned engineering archive for one day. No registry publication or service deployment is included. See [the source and archive checks](docs/repository.md) and the [test guide](docs/verification.md) for reproducible commands.

## Build from source

For a single-machine build, use a clean clone, a current stable Rust compiler with the native C toolchain, Node 22 or later and Python 3.11 or later. Choose a new output file outside the repository. On Windows x64 with WebView2, the following command builds the desktop application, CLI and single-owner server.

```powershell
python tools/build-portable.py --desktop ../Postral-Windows.zip
```

For the CLI and server alone, run `python tools/build-portable.py ../Postral-Core.zip`. Both variants run the Rust and loopback tests, create a ZIP, then use the extracted CLI to back up and restore a synthetic profile. They require no production credentials. Keep these unsigned test builds private. Use the [verification guide](docs/verification.md) for the separate installer and full engineering archive.

The tested compiler is Rust 1.100 on Windows 11 with MSVC, Windows SDK and WebView2. Use the locked graph. The verified Studio bundle is checked in. Rebuild it using [the prototype instructions](prototype/README.md) before changing the interface. Tauri copies it during the desktop build. No external Node, PostgreSQL or Docker runtime is required for native Studio.

```powershell
$env:CARGO_TARGET_DIR = Join-Path (Get-Location) '.postral-work/target'
rtk proxy cargo test --locked --manifest-path native/Cargo.toml -j 2
rtk proxy cargo build --locked --release --bin postral --manifest-path native/Cargo.toml -j 2
rtk proxy cargo build --locked --features desktop --bin postral-desktop --manifest-path native/Cargo.toml -j 1
rtk proxy cargo build --locked --manifest-path server/Cargo.toml -j 1
rtk proxy node tools/desktop-check.cjs
rtk proxy node tools/desktop-package.cjs
```

For the retained TypeScript reference, use Node 22.24.0 and pnpm 10.6.1. Run `pnpm install --frozen-lockfile --ignore-scripts`, then `pnpm exec prisma generate --schema libraries/nestjs-libraries/src/database/prisma/schema.prisma`. Review the [identity exceptions](docs/identity-reference.md). Run `python tools/baseline.py --postral sdk backend orchestrator commands` and the guarded `python tools/build-web.py` on an adequately provisioned host. The latter uses psutil. Check the recorded exit code of each command in evidence/P05/build. Full operation needs separate local services and provider setup. Keep legacy automation and the inherited extension out of local packages.

## Source and obligations

This repository derives from [the upstream repository](https://github.com/gitroomhq/postiz-app) at v2.31.0, fac8de3eda2c79babfba1e962f0e4730479120e7. The parent of the public planning tag postral-plan-public-v1 contains the exact upstream tree. The original project history remains available at its upstream tag. [Revision mapping](docs/public-history.json) connects the recorded test runs with their public commits. Inherited workflows and repository metadata are stored inactive in reference/automation. Postral changes for this private build were made on 30 December 2026. See [LICENSE](LICENSE), [notices](prototype/NOTICES.txt) and [source register](docs/master-plan-v1/sources.json). Preserve applicable notices and corresponding source obligations. Separate asset, codec and third-party terms require review before any redistribution. Only the development repository is authorized for publication. Public deployment, live posting and production releases require separate approval.
