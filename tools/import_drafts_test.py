import csv
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from import_drafts import batch

HEADER = "id,account,body\r\n"
TEXT = 'أهلا, "صباح الخير"\r\nA second line'
GOOD = HEADER + 'one,x,"أهلا, ""صباح الخير""\r\nA second line"\r\ntwo,threads,Next'


class ImportTests(unittest.TestCase):
    def test_format(self):
        request, count = batch(io.BytesIO(GOOD.encode("utf-8-sig")), "brand")
        self.assertEqual(count, 2)
        self.assertEqual(json.loads(request)["items"][0]["body"], TEXT)
        for bad in [HEADER, "id,account,body,op\na,x,b,schedule",
                    HEADER+"one,x,\"bad", GOOD+"\none,x,duplicate", HEADER+"a,threads,\0",
                    HEADER+"one,schedule,test", HEADER+"x,x,  ", HEADER+"x,x,a,1",
                    HEADER+"".join(f"{i},x,text\n" for i in range(501))]:
            with self.subTest(size=len(bad)), self.assertRaises((ValueError, csv.Error)):
                batch(io.BytesIO(bad.encode()), "brand")

    @unittest.skipUnless("POSTRAL_EXE" in os.environ, "requires built native CLI")
    def test_persistent_transaction(self):
        exe = os.environ["POSTRAL_EXE"]
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "profile.db"
            source = Path(temp) / "news.csv"

            def native(request):
                return json.loads(subprocess.check_output([exe, "--db", database, "json"],
                                  input=json.dumps(request).encode()))

            brand, other = [native(dict(op="brand", name=n))["id"] for n in ("A", "B")]

            def run(text, owner=brand, code=0):
                source.write_bytes(text.encode())
                p = subprocess.run([sys.executable, "-B", Path(__file__).with_name("import_drafts.py"),
                                    "--exe", exe, "--db", database, "--brand", owner, source],
                                   capture_output=True)
                self.assertEqual(p.returncode, code, p.stderr)
                self.assertNotIn("صباح".encode(), p.stdout+p.stderr)

            run(GOOD)
            run(GOOD)
            run(HEADER+"new,x,First\none,x,Changed", code=1)
            run(HEADER+"new,x,First\ntwo,threads,Next", other, 1)
            run(HEADER+"new,x,First\nbig,threads,"+"z"*501, code=1)
            native(dict(op="snapshot"))
            db = sqlite3.connect(database)
            try:
                self.assertEqual(db.execute("SELECT brand,id,body,state,rev FROM posts ORDER BY id").fetchall(),
                                 [(brand,"one",TEXT,"draft",1), (brand,"two","Next","draft",1)])
            finally:
                db.close()


if __name__ == "__main__":
    unittest.main()
