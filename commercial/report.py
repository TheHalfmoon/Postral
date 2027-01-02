"""Render both public readiness reports from the same reviewed inputs. Run with -B."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

from report_ar import NAMES

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DOC = ROOT / "docs/commercial"
STATES = ("VERIFIED", "PARTIAL", "BLOCKED_EXTERNAL", "OPEN")
COLLECTIONS = ("gates", "journeys", "rows")
LEGACY = ROOT / "docs/master-plan-v1/register.json"
ORDER_NAMES = {
    "CW01": "Discovery and provenance", "CW02": "Application integration",
    "CW03": "Organizations, workspaces and brands", "CW04": "Subscriptions and limits",
    "CW05": "Public pages, onboarding and consoles", "CW06": "Content, media and approvals",
    "CW07": "Channels and publishing", "CW08": "Analytics, AI and developer tools",
    "CW09": "Community and native clients", "CW10": "Operations, costs and privacy",
    "CW11": "Release decision",
}


def validate(matrix, scope, legacy):
    for key in COLLECTIONS:
        expected = scope["features" if key == "rows" else key]
        entries = matrix[key]
        ids = {item["id"] for item in entries}
        if len(ids) != len(entries) or not expected.keys() <= ids:
            raise ValueError(f"Duplicate or missing {key} IDs: {sorted(expected.keys() - ids)}")
        if not expected.keys() <= NAMES.keys():
            raise ValueError(f"Missing Arabic label for {sorted(expected.keys() - NAMES.keys())}")
        for item in entries:
            uid = item["id"]
            if not re.fullmatch(r"[A-Za-z0-9._-]+", uid):
                raise ValueError(f"Invalid identifier {uid!r}")
            state = item["readiness" if key == "rows" else "status"]
            if state not in STATES:
                raise ValueError(f"Unknown status {uid} {state}")
            if key == "rows":
                for field in ("source", "dependencies", "evidence"):
                    if not isinstance(item[field], list):
                        raise ValueError(f"Expected list {uid} {field}")
                if state == "VERIFIED" and not item["evidence"]:
                    raise ValueError(f"Missing supporting evidence {uid}")
            elif not item["proof"]:
                raise ValueError(f"Missing proof or condition {uid}")
    for key, count in (("requirements", 455), ("parity", 68)):
        if len(legacy[key]) != count or len({item["id"] for item in legacy[key]}) != count:
            raise ValueError(f"Reconcile the V1 {key} count before regenerating")


def counts(items):
    values = Counter(item.get("readiness", item.get("status")) for item in items)
    return [values[key] for key in STATES]


def baseline(legacy):
    return {key: [len(legacy[key]), counts(legacy[key])[0]] for key in ("requirements", "parity")}


def md(value):
    if isinstance(value, list):
        value = " · ".join(value)
    return escape(" ".join(str(value).split())).replace("|", r"\|")


def table_row(label, entries):
    return "| " + " | ".join([label, str(len(entries)), *map(str, counts(entries))]) + " |"


def render_markdown(matrix, legacy, fingerprint):
    previous = baseline(legacy)
    outstanding = sum(r["status"] != "VERIFIED" for r in matrix["gates"])
    decision = "Release on hold" if outstanding else "Independent release decision required"
    lines = [
        "# Postral · Commercial readiness", "",
        f"**{decision}.** {outstanding} of {len(matrix['gates'])} release gates still need verification. "
        "Live payments, social publication and production deployment require separate authorization.", "",
        f"**الجاهزية التجارية** · عدد شروط الإطلاق التي لا تزال بحاجة إلى التحقق هو {outstanding} "
        f"من أصل {len(matrix['gates'])}. يتطلب تفعيل الدفع والنشر الفعلي وإطلاق الخدمة موافقة مستقلة.", "",
        "[RC5 results](rc5-results.md) · [RC5 evidence](rc5-evidence.md) · [RC5 queue](rc5-queue.jsonl) · [RC5 EGM review](rc5-review.md) · [RC4 queue](rc4-queue.jsonl) · [Publishing qualification](rc4-providers.json) · [RC3 results](rc3-results.md) · [RC3 evidence](rc3-evidence.md) · [Execution queue](execution.jsonl) · [RC2 results](rc2-results.md) · [Founder actions](founder-actions.md) · [Master plan](Plan.md) · [Independent review](review.md) · [Commercial matrix](matrix.json) · "
        "[Bilingual dashboard](dashboard.html) · [Evidence and active blockers](verification.md) · [Operating procedure](operations.md)", "",
        "Open the dashboard from a checkout to search in English or Arabic. GitHub displays its HTML source.", "",
        "## Commercial scope", "",
        "Only verified entries count toward completion. Partial work and external dependencies remain unresolved. "
        "These groups overlap and must be assessed separately.", "",
        "| Group | Total | Verified | Partial | External blocker | Open |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        table_row("Release gates", matrix["gates"]),
        table_row("Customer journeys", matrix["journeys"]),
        table_row("Capabilities", matrix["rows"]), "",
        "## Preserved V1 records", "",
        f"The [original report](../progress.md#requirements) records {previous['requirements'][1]} verified "
        f"requirements out of {previous['requirements'][0]}. The [comparison register](../parity.md) has "
        f"{previous['parity'][1]} verified comparisons out of {previous['parity'][0]}. "
        "These results keep their original scope. [Look up an original ID](../master-plan-v1/register.json).", "",
    ]
    for key, title in [("gates", "Release gates"), ("journeys", "Customer journeys")]:
        lines += [f"## {title}", "", "| ID | Check | Status | Evidence or acceptance condition |",
                  "| --- | --- | --- | --- |"]
        for item in matrix[key]:
            lines.append(f"| {item['id']} | {md(item['name'])} | {item['status']} | {md(item['proof'])} |")
        lines.append("")
    grouped = defaultdict(list)
    for row in matrix["rows"]:
        grouped[row["order"]].append(row)
    lines += ["## Capability status by work order", "",
              "| [Work order](Plan.md#work-orders-and-exit-criteria) | Total | Verified | Partial | External blocker | Open |",
              "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for key, rows in sorted(grouped.items()):
        lines.append(table_row(f"{md(key)} · {ORDER_NAMES.get(key, 'Additional scope')}", rows))
    lines += ["", "Expand a work order to look up a capability. The [matrix](matrix.json) records the source files, "
              "reference behavior, dependencies, acceptance test and available evidence for each ID.", ""]
    for key, rows in sorted(grouped.items()):
        lines += ["<details>", f"<summary>{md(key)} · {len(rows)} capabilities</summary>", "",
                  "| ID | Capability | Status | Remaining work |", "| --- | --- | --- | --- |"]
        for item in rows:
            lines.append(f"| {item['id']} | {md(item['capability'])} | {item['readiness']} | {md(item['gap'])} |")
        lines += ["", "</details>", ""]
    lines += [f"Input digest `{fingerprint}`. Regenerate with `python -B commercial/report.py` "
              "and check for drift with `python -B commercial/report.py --check`.", ""]
    return "\n".join(lines)


def render(matrix, scope, legacy):
    validate(matrix, scope, legacy)
    data = {key: matrix[key] for key in COLLECTIONS}
    data["previous"] = baseline(legacy)
    data["original"] = [dict(id=row["id"],capability=row["behavior"],status=row["status"],
                             acceptance=row["acceptance"],evidence=[row["evidence"]] if row.get("evidence") else [])
                        for row in legacy["requirements"]]
    assert len({row["id"] for row in data["original"]+data["rows"]})==971
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    fingerprint = sha256(raw.encode()).hexdigest()[:12]
    data["ar"] = NAMES
    data["fingerprint"] = fingerprint
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    template = (HERE / "report.template.html").read_text(encoding="utf-8")
    if template.count("__MATRIX__") != 1:
        raise ValueError("Dashboard data placeholder missing")
    return {"dashboard.html": template.replace("__MATRIX__", encoded),
            "readiness.md": render_markdown(matrix, legacy, fingerprint)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if either generated output is stale")
    check = parser.parse_args().check
    matrix, scope, legacy = (json.loads(path.read_bytes()) for path in
                             (DOC / "matrix.json", DOC / "scope.json", LEGACY))
    for name, text in render(matrix, scope, legacy).items():
        path = DOC / name
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Stale report {path.relative_to(ROOT)}")
        else:
            path.write_text(text, encoding="utf-8", newline="\n")
        print("Checked" if check else "Wrote", path.relative_to(ROOT))


if __name__ == "__main__":
    main()
