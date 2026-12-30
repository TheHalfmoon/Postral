"""Verify the extracted Windows payload on a system with 7-Zip."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

def digest(p):
    return sha256(p.read_bytes()).hexdigest()

def check(condition, message):
    if not condition:
        raise SystemExit(message)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("installer", type=Path)
    parser.add_argument("--extractor", default="7z")
    parser.add_argument("--record", action="store_true")
    args = parser.parse_args()
    record = Path("evidence/P11/continuation-package.json")
    package = json.loads(record.read_bytes())
    check(digest(args.installer) == package["files"][1]["sha256"], "Installer digest differs")
    expected = {
        "postral-desktop.exe": package["files"][0]["sha256"],
        "LICENSE.txt": digest(Path("LICENSE")),
        "Studio-NOTICES.txt": digest(Path("prototype/NOTICES.txt")),
    }
    with TemporaryDirectory() as work:
        subprocess.run([args.extractor, "x", "-y", "-o" + work, str(args.installer.resolve())],
                       check=True, stdout=subprocess.DEVNULL)
        measured = {}
        for name, checksum in expected.items():
            matches = list(Path(work).rglob(name))
            check(len(matches) == 1 and matches[0].is_file() and not matches[0].is_symlink(),
                  "Missing or duplicate " + name)
            measured[name] = digest(matches[0])
            check(measured[name] == checksum, "Unexpected payload " + name)
    if args.record:
        package["extracted"] = measured
        record.write_bytes((json.dumps(package, indent=2) + "\n").encode())
    check(measured == package.get("extracted"), "Recheck the package and use --record")
    print("PASS installer and extracted application, license and notices")

if __name__ == "__main__":
    main()
