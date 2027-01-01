"""HTTP contract checks on the built application. Keep responses and mail in memory."""
from contextlib import contextmanager
from email import policy
from email.parser import BytesParser
from http.client import HTTPConnection
from http.cookies import SimpleCookie
import json
from pathlib import Path
import re
import secrets
from socketserver import StreamRequestHandler, ThreadingTCPServer
from threading import Thread
from urllib.parse import urlencode

HOST = "127.0.0.1"
WEB = "http://127.0.0.1:4200"
MARKER = "Postral • مسودة 🗓️"


class Inbox(StreamRequestHandler):
    """Local SMTP sink for Nodemailer. No relay, TLS or external delivery."""
    def handle(self):
        def answer(text):
            self.wfile.write((text + "\r\n").encode("ascii"))

        self.request.settimeout(10)
        answer("220 localhost")
        while line := self.rfile.readline(8192):
            command = line.partition(b" ")[0].strip().upper()
            if command in (b"EHLO", b"HELO"):
                answer("250-localhost\r\n250 AUTH PLAIN")
            elif command == b"AUTH":
                # The sink only acknowledges synthetic loopback credentials.
                answer("235 2.7.0 OK")
            elif command == b"DATA":
                answer("354 OK")
                data = bytearray()
                while len(data) < 256 * 1024:
                    chunk = self.rfile.readline(8192)
                    if not chunk:
                        return
                    if chunk == b".\r\n":
                        break
                    data.extend(chunk)
                else:
                    answer("552 Too large")
                    return
                self.server.messages.append(BytesParser(policy=policy.default).parsebytes(data))
                answer("250 OK")
            elif command == b"QUIT":
                answer("221 OK")
                return
            else:
                answer("250 OK")


@contextmanager
def mailbox():
    with ThreadingTCPServer((HOST, 2525), Inbox) as server:
        server.messages = []
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.messages
        finally:
            server.shutdown()
            thread.join()


def request(path, *, port=3000, body=None, cookie="", status=200, action=None):
    headers = {"Accept-Language": "en", "User-Agent": "Postral hosted check", "Origin": WEB}
    if cookie:
        headers["Cookie"] = cookie
    if action:
        headers["x-postral-action"] = action
    if body is not None:
        headers["Content-Type"] = "application/json"
    client = HTTPConnection(HOST, port, timeout=20)
    try:
        client.request("POST" if body is not None else "GET", path,
                       json.dumps(body).encode() if body is not None else None, headers)
        response = client.getresponse()
        data = response.read()
        if response.status != status:
            print(f"HTTP {response.status}, expected {status}")
            raise AssertionError("Unexpected response")
        return data, response.headers
    finally:
        client.close()


def api(path, **kwargs):
    return json.loads(request(path, **kwargs)[0])


def preflight():
    client = HTTPConnection(HOST, 3000, timeout=10)
    try:
        client.request("OPTIONS", "/commercial/trial", headers={
            "Origin": WEB, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-postral-action"})
        response = client.getresponse()
        response.read()
        assert response.status == 204
        assert response.headers["Access-Control-Allow-Origin"] == WEB
        assert response.headers["Access-Control-Allow-Credentials"] == "true"
        assert "POST" in response.headers["Access-Control-Allow-Methods"].split(",")
        allowed = response.headers["Access-Control-Allow-Headers"].lower().split(",")
        assert {"content-type", "x-postral-action"} <= {name.strip() for name in allowed}
    finally:
        client.close()


def closed_payments(cookie):
    before = api("/commercial/subscription", cookie=cookie)
    offer = {"billing": "STANDARD", "period": "MONTHLY"}
    for route, body in [
        ("apply-discount", {}), ("finish-trial", {}),
        ("subscribe", offer), ("embedded", offer), ("prorate", offer),
        ("sync", {"provider": "revenuecat"}), ("sync", {"provider": "stripe"}),
        ("cancel", {"cancel": True}), ("cancel", {"cancel": False}),
        ("portal", None), ("invoices", None), ("renewal", None),
    ]:
        result = api("/billing/" + route, cookie=cookie, body=body, status=503)
        assert result["code"] == "BILLING_DISABLED"
    for path in ("/stripe", "/payment/stripe", "/payment/revenuecat"):
        result = api(path, body={}, status=503)
        assert result["code"] == "BILLING_DISABLED"
    assert api("/commercial/subscription", cookie=cookie) == before


def quotes(cookie):
    catalog = json.loads(Path("libraries/helpers/src/commercial/catalog.json").read_bytes())
    response = api("/user/subscription/tiers", cookie=cookie)
    assert response["checkoutEnabled"] is False and response["experimental"] is True
    assert response["catalogVersion"] == catalog["version"]
    assert response["trial"] == {"plan": catalog["trialPlan"], "days": catalog["trialDays"],
                                 "autoCharge": False}
    for interval, cents in [("month", "monthlyCents"), ("year", "annualCents")]:
        expected = {name: (plan[cents], plan["limits"]["channels"], catalog["currency"])
                    for name, plan in catalog["plans"].items() if (plan[cents] or 0) > 0}
        observed = {offer["name"]: (offer["amountCents"], offer["channels"], offer["currency"])
                    for offer in response[interval]}
        assert observed == expected and len(response[interval]) == len(expected)


def page(path, titles, cookie=""):
    content, headers = request(path, port=4200, cookie=cookie)
    assert headers.get_content_type() == "text/html"
    html = content.decode()
    assert any(title in html for title in titles)
    assert "/_next/static/" in html and 'id="__next_error__"' not in html


def owner(tag, messages, *, cloud=True, legacy_billing=False):
    email = f"cw02-{tag}@example.invalid"
    company = f"Postral test {tag}"
    account = {"provider": "LOCAL", "email": email, "password": secrets.token_urlsafe(24)}
    data, headers = request("/auth/register", body={**account, "company": company})
    assert json.loads(data)["activate"] is True and headers.get("activate") == "true"
    assert "set-cookie" not in headers
    request("/auth/login", body=account, status=400)
    mail, = [m for m in messages if m["To"] == email and m["Subject"] == "Activate your account"]
    html = mail.get_body(preferencelist=("html",)).get_content()
    code, = re.findall(re.escape(WEB) + r'/auth/activate/([^"]+)"', html)
    assert api("/auth/activate", body={"code": code})["can"] is True
    assert api("/auth/activate", body={"code": code})["can"] is False
    data, headers = request("/auth/login", body=account)
    assert json.loads(data)["login"] is True
    jar = SimpleCookie()
    for value in headers.get_all("Set-Cookie", []):
        jar.load(value)
    assert jar["auth"]["httponly"] and jar["auth"]["secure"]
    cookie = jar["auth"].OutputString(attrs=[])
    profile = api("/user/self", cookie=cookie)
    assert profile["email"] == email and profile["orgId"] and profile["orgName"] == company
    # Both are organization owners. Neither is granted a platform operator role.
    expected = ("FREE", 0) if cloud else ("ULTIMATE", 10000)
    assert (profile["tier"], profile["totalChannels"]) == expected
    # Non-Cloud, key-configured billing exposes the original organization
    # trial flag on /user/self. Cloud requires explicit trial enrollment.
    assert profile["isTrailing"] is legacy_billing and profile["allowTrial"]
    assert profile["role"] == "SUPERADMIN" and profile["admin"] is False
    print(f"PASS owner {tag} registration, blocked pre-activation login, SMTP verification, replay denial and session")
    return cookie, profile["orgId"]


def trial(a, b):
    assert api("/commercial/studio", cookie=a[0]) == {"available": False, "model": None}
    before = api("/commercial/overview", cookie=a[0])
    assert before["orgId"] == a[1] and before["contract"] is None and before["spaces"] == []

    def enroll():
        created = api("/commercial/trial", cookie=a[0], body={"name": "Studio", "expectedOrg": a[1]},
                      action="trial", status=201)
        return created["spaceId"]

    request("/commercial/trial", cookie=a[0], body={"name": "Studio", "expectedOrg": b[1]},
            action="trial", status=409)
    request("/commercial/operations", cookie=a[0], status=403)
    space = enroll()
    assert space and enroll() == space
    active = api("/commercial/overview", cookie=a[0])
    profile = api("/user/self", cookie=a[0])
    assert profile["tier"].lower() == active["contract"]["plan"] == "creator"
    assert profile["totalChannels"] == active["contract"]["channels"] == 5
    assert profile["isTrailing"] and not profile["allowTrial"] and not profile["cloudOptions"]["ai"]
    assert active["orgId"] == a[1] and len(active["spaces"]) == 1
    assert active["spaces"][0] == {"id": space, "name": "Studio", "role": "owner", "brands": 1}
    assert [item["kind"] for item in active["history"]] == ["trial"]
    catalog = json.loads(Path("libraries/helpers/src/commercial/catalog.json").read_bytes())
    plan = catalog["trialPlan"]
    assert active["contract"]["state"] == "trial" and active["contract"]["plan"] == plan
    for limit in ("channels", "scheduled"):
        assert active["contract"][limit] == catalog["plans"][plan]["limits"][limit]
    assert api("/commercial/reviews",cookie=a[0]) == {"orgId":a[1],"items":[]}
    other = api("/commercial/overview", cookie=b[0])
    assert other["orgId"] == b[1] and other["contract"] is None and other["spaces"] == []


def calendar(cookie, day):
    query = urlencode({"startDate": f"2030-02-{day}T00:00:00.000Z",
                       "endDate": f"2030-02-{day}T23:59:59.999Z"})
    return api("/posts?" + query, cookie=cookie)["p"]


def draft(a, b, sql, restart):
    cookie, organization = a
    assert organization != b[1]
    # Seed only an unavailable channel. User, organization and draft must come from the app.
    sql("""INSERT INTO "Integration" (id, "internalId", "organizationId", name,
           "providerIdentifier", type, token, disabled, "refreshNeeded")
           VALUES ('cw02-disconnected','fixture',:'org','Disconnected','threads','social','',true,true);""",
        org=organization)
    body = {"type": "draft", "date": "2030-02-01T08:15:00.000Z", "tags": [], "shortLink": False,
            "posts": [{"integration": {"id": "cw02-disconnected"}, "settings": {"__type": "threads"},
                       "value": [{"content": MARKER, "image": []}]}]}
    result, = api("/posts", cookie=cookie, body=body, status=201)
    assert result["integration"] == "cw02-disconnected" and result["postId"]
    for phase in ("creation", "restart"):
        if phase == "restart":
            restart()
        item, = calendar(cookie, "01")
        assert item["i"] == result["postId"] and item["c"] == MARKER
        assert item["n"]["i"] == "cw02-disconnected" and item["s"] == "DRAFT"
        assert calendar(cookie, "02") == [] and calendar(b[0], "01") == []
        assert sql("""SELECT count(*) FROM "Post"
                      WHERE id=:'id' AND "organizationId"=:'org' AND state='DRAFT'
                        AND "releaseId" IS NULL AND "releaseURL" IS NULL;""",
                   id=item["i"], org=organization) == "1"
        assert sql('SELECT count(*) FROM "Post";') == "1"
        print(f"PASS {phase} | one unchanged bilingual draft, adjacent window empty, second tenant empty, no receipt")
