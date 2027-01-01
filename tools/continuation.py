"""Evidence for the second pass. Keep historical records and their binary IDs."""
import re


def assess(read, mark):
    rust = 'evidence/P07/continuation.json'
    sdk = 'evidence/P17/local-sdk.json'
    provider = 'evidence/P17/provider-delivery.json'
    stress = 'evidence/P20/reliability.json'
    pg = 'evidence/P05/roundtrip.json'
    parity = 'evidence/P05/parity.json'
    for path, total in ((sdk, 6), (provider, 14)):
        result = read(path)
        assert result['typeCheck'] == result['exit'] == 0
        assert all(s in result['results'] for s in [
            f'# pass {total}', f'# tests {total}', '# fail 0', '# skipped 0', '# cancelled 0'])
    commands = read(rust)['after']
    assert all(c['exit'] == 0 for c in commands)
    results = '\n'.join(s for c in commands for s in c['results'])
    assert sum(map(int, re.findall(r'test result: ok\. (\d+) passed; 0 failed', results))) == 24
    for test in ('dst_and_riyadh', 'reschedule_handles_half_hour_folds_and_clears_stale_zone',
                 'invalid_local_times_leave_the_batch_and_audit_unchanged',
                 'receipt_commit_failure_never_reports_completion',
                 'duplicate_legacy_receipts_roll_back_the_entire_migration'):
        assert f'test {test} ... ok' in results
    load = read(stress)
    assert load['isolation'] == dict(rejected_reads=6, rejected_edits=6, rejected_mixed_batches=1)
    assert load['edit'] == load['schedule'] == dict(accepted=1, conflicts=2)
    assert load['tick_completions'] == [0, 1] and load['matched_receipts'] == 1
    assert load['restart_completions'] == load['restored_completions'] == 0
    assert load['restored_states'] == dict(draft=10000, missed=1, simulated=1, uncertain=100002)
    assert load['restore_fenced'] == 100001 and load['overwrite_rejected']
    assert len(load['scoped_snapshots']) == 7
    for k, count in [('draft', 10000), ('scheduled', 100000)]:
        assert sum(s[k] for s in load['scoped_snapshots'].values()) == count
    comparison = read(parity)
    assert comparison['summary']['controllers'] == {'MATCH': 32, 'DIFFERENT': 1}
    routes = comparison['routes']
    path = 'apps/backend/src/api/routes/billing.controller.ts'
    assert [file for file,r in routes.items() if r['result'] != 'MATCH'] == [path]
    changes = [(a,b) for a,b in zip(routes[path]['referenceDeclarations'],routes[path]['currentDeclarations'],strict=True) if a!=b]
    (before, after), = changes
    assert before['handler']=='BillingController.sync' and before['endpoint']=='POST /billing/sync'
    policy = "  @CheckPolicies([AuthorizationActions.Create, Sections.ADMIN])\n"
    assert after == dict(before,signature=before['signature'].replace("  async sync(", policy+"  async sync("))
    assert comparison['summary']['routes'] == 275 and len(comparison['rows']) == 68
    assert comparison['summary']['rowsWithFixtures'] == 68
    assert comparison['summary']['fixtures'] == dict(MATCH=162, DIFFERENT=14)
    assert comparison['summary']['coverage']['pairedHandlers'] == 275
    assert len(comparison['boundaries']) == comparison['summary']['coverage']['additionalBoundaryChecks'] == 216
    assert sum(bool(row['calls']) for row in comparison['boundaries']) == 204
    assert comparison['summary']['coverage']['changedHandlersWithoutPair'] == []
    assert comparison['summary']['differences'] == dict(
        RESPONSE_CORRECTION=2, VALIDATION_CORRECTION=7, IDENTITY_CHANGE=2, OPTIONAL_DIAGNOSTIC=1, BREAKING_DEFAULT=2)
    assert all(row['fixtureGroups'] and row['pendingRuntime'] for row in comparison['rows'])
    assert read(pg)['referenceTree'] == comparison['referenceTree']
    assert read(pg)['comparison'] == dict(legacy='MATCH', declaredVersion='INTENTIONAL_DIFFERENCE')
    fault = 'evidence/P20/interruption.json'
    cases = read(fault)
    assert load['cli_sha256'] == cases['cli_sha256']
    for key in ('migration', 'bulk'):
        case = cases[key]
        assert case['exact_recovery'] and case['exit_code'] != 0
        assert case['complete_wal_frames'] > 0 and case['commit_frames'] == 0
    assert cases['migration']['recovered_version'] == 1 and cases['migration']['retry_version'] == 2
    assert cases['migration']['backfilled_attempts'] == cases['bulk']['retried_drafts'] == 120
    assert cases['bulk']['replayed'] == 0
    suspend = 'evidence/P20/suspend.json'
    checks = read(suspend)['checks']
    assert len(checks) == 3 and all(step['exit'] == 0 for step in checks)
    assert 'test suspended_worker_rechecks_a_long_clock_gap_before_finishing ... ok' in checks[1]['results']
    assert sum(map(int, re.findall(r'test result: ok\. (\d+) passed; 0 failed', '\n'.join(checks[1]['results'])))) == 25
    mark('3311', 'VERIFIED', suspend,
         'Representative suspension test. A parked worker resumes after a virtual day and cannot finish the expired claim. Physical OS sleep remains untested.')
    mark('1924', 'PARTIAL', suspend,
         'Virtual scheduler pause verified in Rust. Actual laptop sleep and operating system notifications remain untested.')
    mark('0000', 'PARTIAL', 'docs/master-plan-v1/continuation.md',
         'All work orders have positive and negative cases. Individual execution and final independent admission remain open.')
    mark('1300 1603 1610 1614', 'PARTIAL', pg,
         'Paired PostgreSQL service and calendar persistence with two organizations. Temporal and metrics substituted.')
    for suffix in '1601 1604 1605 1606 1613 1616 1623 1625 1626 1627 1633 2806'.split():
        case = next(c for c in comparison['rows'] if c['id'].endswith('-' + ('1627' if suffix == '2806' else suffix)))
        assert case['fixtureGroups']
        mark(suffix, 'PARTIAL', parity, 'Isolated TypeScript fixtures only. ' + case['pendingRuntime'])
    mark('1905 1906', 'VERIFIED', rust,
         'Native scheduling and rescheduling accept IANA zones, distinguish repeated hours, reject gaps, and preserve the selected instant. Browser editing is separate.')
    mark('1902 1922 1930 1931 2000 2001 2007 2615', 'PARTIAL', rust,
         'Native SQLite transaction and revision history, rollback on migration failure and simulated scheduling. No physical outage or live publishing.')
    mark('1923', 'PARTIAL', 'evidence/P11/continuation-webview.json',
         'Windows hidden worker and reopen tested in an unsigned build. No platform-wide service guarantee.')
    mark('1907 1914 1932 2009 2501 2502 2503 2504 2505 2506 2507 2510 2519 3505', 'PARTIAL', stress,
         'Seven synthetic brand calendars and concurrent local workers. These measurements do not establish multi-user authorization.')
    mark('3301 3302 3303 3305 3306 3310 3316 3317', 'VERIFIED', stress,
         'Representative tests only. SQL fixtures, real CLI races, process restarts and restore with a single local simulation receipt.')
    mark('3314 3319', 'VERIFIED', rust,
         'Representative SQLite capacity limit and transition tests. No full-volume physical disk exhaustion.')
    mark('3307 3308 3312 3318', 'VERIFIED', provider,
         'Representative tests with controlled provider delays, interrupted requests, HTTP 401 and a child exiting after acceptance. No live qualification.')
    mark('3309 3315', 'VERIFIED', fault,
         'Killed a native CLI process with verified uncommitted WAL frames in a real migration and in a bulk write. Recovered the previous rows exactly and retried once.')
    mark('3304', 'VERIFIED', provider,
         'Two synthetic connected identities, one ledger and one draft. A lost acknowledgement on one account must leave the other independent.')
    mark('1800 1804 1805 1808 1810 1811 1812 1813 1814 1816 3418 3511 3513', 'PARTIAL', 'evidence/P09/native-media.md',
         'Linux standalone Rust/C conversion of bounded static PNG input. Separate from FFmpeg and the desktop uploader.')
    mark('3313', 'VERIFIED', 'evidence/P09/native-media.md',
         'Representative conversion failure. The Linux image test limits output to ten bytes and checks cleanup when the write fails.')
    mark('1621 1901 1909 1910 1920 1921 1925 1927 1928 1929 2312 2317 2319 2322 2323 2324 2325 2517 2811 3502 3508 3512 3514',
         'PARTIAL', provider, 'Opt-in Mastodon text and metrics. Synthetic transport and ledger checks. The separate Cloud worker is tested offline. Native scheduling integration and provider qualification remain open.')
    mark('2320', 'PARTIAL', 'evidence/providers/limits.json',
         'The acquired methods were compared on isolated inputs. Current vendor limits require separate verification.')
    mark('2308 2328', 'PARTIAL', parity,
         'YouTube single-video filename validation on synthetic inputs. No content decoding, permission checks or provider requests.')
    mark('2603', 'PARTIAL', 'evidence/P05/counter.json', 'A subset of text counting cases across the original and native implementations.')
    mark('2613 2616 2619 2804 2808 2810 2812 2813 2815 2816 3420 3503 3504', 'PARTIAL', sdk,
         'Local client with explicit grants and versioned approval, edits and schedule commands. No hosted role policy.')
    mark('2203 2207 2210 2223', 'PARTIAL', 'docs/commercial/verification.md',
         'Hosted Cloud owner and second-tenant checks, held UTC queue and isolated PostgreSQL restore. Full server upgrade and cross-client recovery still require qualification.')
    mark('2701 2702 2711', 'PARTIAL', 'docs/commercial/verification.md',
         'Studio content generation and rewrite protocol with metering. Bilingual campaign prompt to edited workspace draft. Deterministic test responses only. Inference quality and campaign orchestration remain open.')
    mark('2412', 'PARTIAL', 'docs/commercial/verification.md',
         'Client engagement reports at desktop and mobile widths in both locales. Keyboard, contrast and system theme remain open.')
    mark('2413 2516', 'PARTIAL', 'docs/commercial/verification.md',
         'Browser approval of the current text revision on desktop and phone widths. Delegated roles, attachments and full keyboard, contrast and theme coverage remain open.')

    mark('2411 1911 2816', 'PARTIAL', 'docs/commercial/verification.md',
         'Cloud queue withdrawal checks the exact revision, owner, original status and worker claim. Keyboard, contrast, theme and all-edition cancellation remain open.')
    mark('2415 2518 2820', 'PARTIAL', 'docs/commercial/verification.md',
         'Bilingual workspace invitations, scoped image assignment, contribution and editorial approval. Device, keyboard, aggregate client isolation and public API qualification remain open.')
    mark('1919 2326', 'PARTIAL', 'docs/commercial/verification.md',
         'Cloud checks revision, approval, authorization and account-bound receipts. Ambiguous attempts remain locked. Native provider reconciliation and vendor acceptance are open.')
    mark('1802', 'PARTIAL', 'docs/commercial/verification.md',
         'Sharp uses libvips for bounded Cloud image decoding and resizing. No native replacement or comparative benchmark.')
    mark('2301 2302 2303 2304 2305 2306 2307 2309 2310 2311 2313 2314', 'PARTIAL', 'commercial/providers/evidence.json',
         'Isolated methods with synthetic provider input and responses. No authorized sandbox receipt.')
    mark('2315', 'PARTIAL', 'commercial/providers/evidence.json',
         'Google Business Profile has 45 isolated cases for location discovery, publication receipts, errors and daily metrics. Authorized sandbox and visibility checks remain open.')
    mark('2102', 'PARTIAL', 'docs/commercial/verification.md',
         'Apple Silicon CLI, Rust queue and loopback tests passed. The application compiled and the ad hoc bundle passed signature checks. Interactive acceptance and distribution remain open.')
    mark('2329', 'PARTIAL', 'docs/commercial/channels.json',
         'Separate operation-level evidence and unavailable sandbox results for all 36 inventoried providers. Nothing authorized for launch.')
    mark('2115', 'PARTIAL', 'prototype/journey.cjs',
         'English and Arabic Studio browser checks exercise keyboard composition and saving, rejected writes and focused approval. OS-level shortcut qualification remains open.')
    desktop='evidence/P11/desktop-hosts.json'
    clean=read(desktop)['independentHosts']
    assert {'intel','windows'} <= set(clean)
    for platform,host in clean.items():
        assert host['job'].startswith('https://github.com/TheHalfmoon/Postral/actions/runs/')
        assert '62f2a83585e42bb00da4331bf72149e9fafe90f0' in host['observations'][0]
        assert 'retention' in host['observations'][-1] or 'intact database' in host['observations'][-1]
    mark('2100', 'VERIFIED', desktop,
         'Clean Windows and Intel Mac hosts installed the Rust application with embedded Studio UI using the system webview. Start, exit, restart and removal passed. No embedded browser runtime distribution.')
    mark('2103', 'VERIFIED', desktop,
         'Fresh Intel Mac installed the ad hoc bundle. Two snapshot-triggered exits, restart, removal and exact SQLite retention passed. No Finder or signed release acceptance.')
    if 'silicon' in clean:
        mark('2102', 'VERIFIED', desktop,
             'Fresh Apple Silicon Mac installed the ad hoc bundle. Two snapshot-triggered exits, restart, removal and exact SQLite retention passed. No Finder or signed release acceptance.')
    mark('2107 2116', 'VERIFIED', desktop,
         'Fresh default local database created by Studio. Packaged CLI added a bilingual brand. The restarted webview requested the same workspace. Removal preserved the exact snapshot and SQLite integrity.')
    mark('2126 2129', 'VERIFIED', desktop,
         'Installed local Studio started, exited and reopened the workspace without Postral login or AI subscription. Limited to the local edition and its synthetic workload.')
    mark('2120', 'PARTIAL', 'tools/macos-lifecycle.py',
         'Debug-only Mac diagnostics report launch stage and snapshot count. No customer-facing diagnostic collection or support export.')
    mark('4100', 'PARTIAL', 'docs/source-recovery.md',
         'An independent runner restored a published Git bundle and checked its digest, revision, source tree and history. Complete release package and distribution rights remain open.')
    mark('4200', 'PARTIAL', 'docs/source-recovery.md',
         'Recovery commands replayed the register, identity, reference and Rust checks from restored source. Truncation was rejected. Full release acceptance remains open.')
    mark('2104', 'PARTIAL', 'docs/commercial/verification.md',
         'Linux CLI, Rust queue, image conversion, interruption and loopback checks passed. No Linux GUI or installer qualification.')
