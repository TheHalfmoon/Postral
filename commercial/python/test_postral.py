import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from postral import Client, PostralError


class Checks(unittest.TestCase):
    def test_input(self):
        for origin in ("http://example.org", "https://example.org/?query", "https://a@b",
                       "https://a/b", "http://127.0.0.1.evil", "https://a\n", "https://a:65536"):
            with self.assertRaises(ValueError):
                Client(origin, "example")
        with self.assertRaises(ValueError):
            Client("https://example.org", "bad\r\nheader")
        c = Client("https://example.org", "example")
        for call, args in ((c.settings, ("../",)), (c.notifications, (True,)),
                           (c.notifications, (-1,)), (c.post_analytics, ("item", 2)),
                           (c.post_analytics, ("?",))):
            with self.assertRaises(ValueError):
                call(*args)

    def test_ipv6_authority(self):
        for origin, port in (("http://[::1]", 80), ("https://[::1]", 443),
                             ("http://[::1]:3000", 3000)):
            client = Client(origin, "example")
            conn = client._transport(client._host, client._port)
            self.assertEqual((conn.host, conn.port), ("::1", port))

    def test_transport(self):
        calls = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                calls.append((self.path, self.headers["Authorization"]))
                code, body = [(200, '["مرحبا"]'), (307, ""), (401, "private"),
                              (200, "private"), (200, "x" * 4194305)][len(calls)-1]
                self.send_response(code)
                if code == 307:
                    self.send_header("Location", "/other")
                self.end_headers()
                self.wfile.write(body.encode())

        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                token = "test-only"
                c = Client(f"http://127.0.0.1:{server.server_port}/", token)
                self.assertNotIn(token, repr(c))
                self.assertEqual(c.notifications(1), ["مرحبا"])
                for code in (307, 401, None, None):
                    with self.assertRaises(PostralError) as caught:
                        c.settings("test")
                    self.assertEqual(caught.exception.status, code)
                    self.assertNotIn(token, str(caught.exception))
                    self.assertNotIn("private", str(caught.exception))
                self.assertEqual(calls, [("/public/v1/notifications?page=1", token)] +
                                 [("/public/v1/integration-settings/test", token)] * 4)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
