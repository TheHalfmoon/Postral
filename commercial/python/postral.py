"""Read scoped Postral v1 data with a caller-supplied grant. Python 3.10+."""
import json
import re
from http.client import HTTPConnection, HTTPSConnection, HTTPException
from urllib.parse import urlsplit

__version__ = "0.1.0"


class PostralError(Exception):
    """Failures never include request headers, URLs or response bodies."""

    def __init__(self, status=None):
        self.status = status
        super().__init__(f"Postral HTTP {status}" if status else "Postral request failed")


class Client:
    """One trusted origin and token. No retries, redirects, ambient proxies or cookies."""

    def __init__(self, origin: str, token: str):
        if not isinstance(token, str) or not re.fullmatch(r'[!-~]+', token):
            raise ValueError("Invalid access token")
        if not isinstance(origin, str) or not re.fullmatch(
            r'https?://(?:[a-zA-Z0-9.-]+|\[::1\])(?::[1-9][0-9]{0,4})?/?', origin
        ):
            raise ValueError("Expected an API origin")
        url = urlsplit(origin)
        if url.scheme == "http" and url.hostname not in ("::1", "127.0.0.1", "localhost"):
            raise ValueError("HTTPS required")
        self._transport = HTTPSConnection if url.scheme == "https" else HTTPConnection
        # HTTPConnection can split an unbracketed IPv6 host at its last colon.
        self._host = url.hostname
        self._port = url.port or self._transport.default_port
        self._token = token

    def _get(self, path):
        conn = self._transport(self._host, self._port, timeout=20)
        try:
            conn.request("GET", "/public/v1/" + path,
                         headers={"Authorization": self._token, "Accept": "application/json"})
            response = conn.getresponse()
            if response.status != 200:
                raise PostralError(response.status)
            limit = 4 * 1024 * 1024
            raw = response.read(limit + 1)
            if len(raw) > limit:
                raise PostralError()
            return json.loads(raw.decode("utf-8"))
        except (OSError, HTTPException, ValueError, RecursionError):
            pass
        finally:
            conn.close()
        raise PostralError()

    @staticmethod
    def _id(value):
        if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', value):
            raise ValueError("Invalid identifier")
        return value

    def me(self):
        return self._get("me")

    def groups(self):
        return self._get("groups")

    def channels(self):
        return self._get("integrations")

    def settings(self, channel_id: str):
        return self._get("integration-settings/" + self._id(channel_id))

    def notifications(self, page: int = 0):
        if type(page) is not int or not 0 <= page <= 999999:
            raise ValueError("Invalid page")
        return self._get(f"notifications?page={page}")

    def post_analytics(self, post_id: str, days: int = 7):
        if type(days) is not int or days not in (1, 7, 30, 90):
            raise ValueError("Invalid period")
        return self._get(f"analytics/post/{self._id(post_id)}?date={days}")
