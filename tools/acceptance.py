"""Attach acceptance criteria to the existing plan without changing its IDs."""
from pathlib import Path
import json
import subprocess

BASE = "03ef5998e0ad373499530823af01345564450cb1"
# Paths where a reviewer starts, observable success, counterexample to exercise.
SCENARIOS = """
tools/plan.py tools/milestones.py|Regenerate all 455 original entries with unique IDs and reachable dependencies|Remove a dependency target or a credited proof in a temporary checkout and require rejection
tools/tree.py tools/discover.py|Recompute the original tree digest and compare all 1115 blobs|A changed byte or missing license invalidates custody
tools/baseline.py package.json|Run the acquired build, capture exits and exercise a persisted user session after restart|Keep any compile failure or missing service visible even when the adapted build works
tools/identity_transform.py tools/identity_scan.py|Match the authorized transformation byte for byte and inspect rendered names in both languages|Fail on obsolete owned marks or unexplained changes to the import
tools/artifact-identity.py tools/reference-preview.cjs|Capture all loaded origins through login, compose and calendar with outbound services disabled|Fail on any unapproved request, including redirects and compiled assets
tools/compare-reference.cjs tools/pg-roundtrip.cjs|Replay identical fixtures and inspect stored data and user-visible effects for every mapped route|Record each missing mapping, changed default and unexpected side effect separately
native/src/lib.rs native/src/main.rs|Write a local revision offline and reopen with identical content and ownership|Reject stale versions and out-of-scope brand reads without changing data
native/src/lib.rs native/migrations/002.sql|Race two claimers and account for exactly one durable completion or one manual review|Kill the claimant after send and prohibit silent replay on expiry or restart
native/migrations/001.sql tools/import.py|Reopen upgraded and restored copies and compare owner, revision and media references|Interrupt migration and restore separately and preserve the previous readable database
native/src/media.rs tools/test-agents.mjs|Decode each exported fixture independently and compare dimensions, format and duration|Reject malformed or oversized input without leaving partial output or overwriting originals
packages/provider-delivery/mastodon.ts packages/provider-delivery/ledger.ts|Compare an approved test-account receipt and analytics with the acquired adapter for each provider|Block revoked, redirected, wrong-account and ambiguous attempts across restart
native/src/bin/desktop.rs tools/desktop-check.cjs|Open a fresh profile, save a bilingual draft, hide and reopen, then verify persistence|Reject unknown commands and prevent a second worker from duplicating a claim
server/src/main.rs server/tests/loopback.cjs|Authenticate two users on isolated workspaces and inspect the same calendar revisions across clients|Deny a cross-workspace mutation, revoked session and conflicting revision
prototype/studio.ts prototype/studio.css|Complete draft to calendar by keyboard on desktop and narrow screens|Retain content and restore focus after validation failure or dialog dismissal
native/src/lib.rs tools/reliability.py|Run seven scoped calendars and compare each count and revision to its own expected set|Reject a mixed-brand batch atomically and verify all seven snapshots again
prototype/model.ts tools/differential.cjs|Compare saved variants, previews, counters and scheduled revisions against the imported composer|Keep the editable draft intact after invalid media or a rejected bulk operation
native/src/agents.rs tools/test-agents.mjs|Exercise an opted-in local suggestion with only the chosen text and require explicit acceptance|Deny unsolicited transfers and preserve content after timeout or cancellation
packages/local-sdk/checks.ts native/src/main.rs|Replay an approved revision through each authorized client and compare readback and audit|Reject malformed requests and every operation outside the granted scope
tools/check-locales.cjs prototype/studio.ts|Compare English and Arabic for the same workflow, mirrored layout, dates and keyboard order|Flag missing labels, clipped controls or reversed mixed-direction account handles
tools/related.py docs/master-plan-v1/sources.json|Build authorized phone sources and pair two disposable devices with an isolated account|Revoke pairing offline and prove queued writes remain blocked after reconnect
tools/reliability.py tools/bench.py|Repeat load, contention, restart and restore with recorded hardware and observed percentiles|Fail on missing revisions, duplicate receipts, unexpected retries or a breached budget
tools/desktop.nsi tools/ci-kit.py|Extract the verified package and exercise install, upgrade and removal on a clean target|Abort corrupt upgrades without deleting the prior user profile
tools/check_start.py evidence/P22/continuation-review.md|Have an independent reviewer reproduce claims and record a disposition per issue|Leave any unrepeatable or unreviewed claim open
native/tests/flows.rs evidence/P22/continuation-recheck.md|Run a failing regression before the patch and pass it on the repaired revision|Reopen a finding if the failure returns under a different revision or ordering
tools/check-dashboard.cjs tools/github-report.py|Compare both languages and every linked proof to the pinned register on GitHub|Reject stale statistics, missing evidence and accidental private content
tools/handoff.py tools/check-handoff.py|Restore a clean archive on an independent host and verify every recorded digest and gate|Reject a truncated archive or absent distribution rights and keep release blocked
""".strip().splitlines()


def bind(orders, requirements, parity):
    original = json.loads(subprocess.check_output(
        ["git", "show", BASE + ":docs/master-plan-v1/register.json"]))
    assert len(requirements) == len(original["requirements"]) == 455
    assert len(parity) == len(original["parity"]) == 68
    for label, rows, keys in (
        ("requirements", requirements, ("id", "order", "reference", "behavior")),
        ("parity", parity, ("id", "feature")),
    ):
        def identity(row):
            return tuple(row[k] for k in keys)
        assert sorted(map(identity, rows)) == sorted(map(identity, original[label])), label

    prior = {r["id"]: r["status"] for r in original["requirements"]}
    assert len(orders) == len(SCENARIOS) == 26
    for n, (order, line) in enumerate(zip(orders, SCENARIOS, strict=True)):
        assert order["id"] == f"P{n:02d}"
        files, positive, negative = line.split("|")
        assert all(Path(f).is_file() for f in files.split()), files
        order.update(files=files.split(), positive=positive, negative=negative)
    for row in requirements:
        previous = prior[row["id"]]
        if previous in ("PARTIAL", "VERIFIED"):
            assert row["status"] in (previous, "VERIFIED"), row["id"]
        if previous == "BLOCKED_EXTERNAL" and row["status"] != previous:
            assert row.get("evidence") and row.get("scope"), row["id"]
        if row["status"] != "NOT_STARTED":
            assert row.get("scope") and Path(row["evidence"]).is_file(), row["id"]
        order = orders[int(row["order"][1:])]
        assert row["id"] in order["requirements"]
        row["scenario"] = order["id"]
    evidence = "evidence/P05/parity.json"
    report = json.loads(Path(evidence).read_bytes())
    matched = {row["id"]: row for row in report["rows"]}
    assert len(matched) == len(report["rows"]) == len(parity)
    paired = "evidence/P05/paired.json"
    observed = json.loads(Path(paired).read_bytes())
    assert observed["reference"] == 'b951c4a4d88371733c160b680253590bb045d373'
    assert observed["cases"].keys() <= matched.keys()
    assert set(observed['jobs']) == {'runtime (reference)', 'runtime (candidate)', 'compare'}
    for row in parity:
        case = matched[row["id"]]
        assert case["feature"] == row["feature"] and case["source"] == row["source"]
        row["comparison"] = {k: case[k] for k in (
            "result", "fixtureGroups", "pendingRuntime", "acceptance")}
        row["comparison"]["observation"] = case.get("observation", "")
        row["comparison"]["evidence"] = evidence
        if row["id"].startswith("SRC-"):
            row.update(status="PARTIAL", evidence=evidence, scope=", ".join(case["scope"]))
        if row["id"] in observed["cases"]:
            record = observed["cases"][row["id"]]
            assert record["contract"] == case["pendingRuntime"] and record["observations"]
            row.update(status="VERIFIED", evidence=paired, scope=record["contract"])
            row["comparison"].update(pendingRuntime="", evidence=paired, runtime=record,
                                     observation="Paired runtime matched at " + observed["candidate"])
