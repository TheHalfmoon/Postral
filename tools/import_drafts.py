"""Import a UTF-8 CSV as one native draft transaction. Never approve or schedule."""
import argparse
import csv
import io
import json
from pathlib import Path
import re
import subprocess
import sys

LIMIT = 1_048_576


def batch(source, brand):
    def identifier(text):
        return re.fullmatch(r'[a-zA-Z0-9_.-]{1,100}', text)

    data = source.read(LIMIT + 1)
    if len(data) > LIMIT or not identifier(brand):
        raise ValueError
    rows = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    if next(rows, None) != ["id", "account", "body"]:
        raise ValueError
    items, ids = [], set()
    for key, account, body in rows:
        if (len(items) >= 500 or not identifier(key) or key in ids or
                account not in ("x", "threads") or not body.strip() or "\0" in body):
            raise ValueError
        ids.add(key)
        items.append(dict(op="draft", brand=brand, id=key, account=account, body=body))
    request = json.dumps(dict(op="bulk", brand=brand, items=items), ensure_ascii=False,
                         separators=(",", ":")).encode()
    if not items or len(request) > LIMIT:
        raise ValueError
    return request, len(items)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--exe", required=True, type=Path)
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--brand", required=True)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    try:
        if not args.db.is_file() or not args.csv.is_file() or args.csv.samefile(args.db):
            raise ValueError
        with args.csv.open("rb") as source:
            request, count = batch(source, args.brand)
        result = subprocess.run([args.exe.resolve(strict=True), "--db", args.db, "json"],
                                input=request, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode:
            print("Import unconfirmed. Check the profile before retrying with the same IDs.", file=sys.stderr)
            return 1
        print(f"Accepted {count} rows. Review the existing draft IDs in Postral.")
        return 0
    except (OSError, ValueError, csv.Error):
        print("Check the executable, profile, brand and CSV format.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
