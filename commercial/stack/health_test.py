"""Disposable loopback checks for the operations probe."""
import asyncio
import json
import unittest
from health import HOST, SERVICES, sample


class Health(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.mode = {}
        self.ports = {}
        self.seen = {}
        for name in SERVICES:
            server = await asyncio.start_server(
                lambda r, w, key=name: self.reply(key, r, w), HOST, 0)
            self.ports[name] = server.sockets[0].getsockname()[1]
            self.addAsyncCleanup(server.wait_closed)
            self.addCleanup(server.close)

    async def reply(self, service, reader, writer):
        try:
            mode = self.mode.get(service)
            if service == 'redis':
                request = await reader.readexactly(14)
                response = b'+PONG\r\n'
            elif service == 'postgres':
                request = await reader.readexactly(8)
                response = b'N'
            else:
                request = await reader.readuntil(b'\r\n\r\n')
                body = {'frontend': b'<html>Postral Login /_next/static/</html>', 'backend': b'{"register":false}',
                        'orchestrator': b'{"status":"ok"}'}[service]
                response = b'HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n' + body
            self.seen[service] = request
            if mode == 'slow':
                await reader.read()
                return
            writer.write(mode or response)
            await writer.drain()
        finally:
            writer.close()

    async def test_recovery_and_privacy(self):
        self.assertTrue((await sample(self.ports))['ok'])
        self.assertEqual(self.seen['postgres'], bytes.fromhex('0000000804d2162f'))
        self.assertEqual(self.seen['redis'], b'*1\r\n$4\r\nPING\r\n')
        self.assertIn(b'GET /auth/login ', self.seen['frontend'])
        self.assertIn(b'GET /health/status ', self.seen['orchestrator'])
        self.assertIn(b'GET /auth/can-register ', self.seen['backend'])
        self.mode = {'backend': b'HTTP/1.0 200 OK\r\n\r\n{"register":"private-marker"}',
                     'redis': b'-NOAUTH private-marker\r\n',
                     'frontend': b'HTTP/1.0 302 Redirect\r\nLocation: https://example.invalid/\r\n\r\n',
                     'orchestrator': 'slow'}
        failed = await sample(self.ports, timeout=0.5)
        self.assertFalse(failed['ok'])
        self.assertNotIn('private-marker', json.dumps(failed))
        self.assertNotIn('example.invalid', json.dumps(failed))
        self.assertEqual({row['service']: row['state'] for row in failed['checks']},
                         {'backend': 'unexpected', 'frontend': 'unexpected', 'postgres': 'ok',
                          'redis': 'unexpected', 'orchestrator': 'timeout'})
        self.mode.clear()
        self.assertTrue((await sample(self.ports))['ok'])

    async def test_login_requires_complete_application_html(self):
        for body in (b'', b'<html>Maintenance</html>', b'<html>Postral Login /_next/static/',
                     b'<html id="__next_error__">Postral Login /_next/static/</html>'):
            self.mode['frontend'] = b'HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n' + body
            self.assertFalse((await sample({'frontend': self.ports['frontend']}))['ok'])
        self.mode['frontend'] = (b'HTTP/1.0 200 OK\r\nContent-Type: text/html\r\nContent-Length: 999\r\n\r\n'
                                 b'<html>Postral Login /_next/static/</html>')
        self.assertFalse((await sample({'frontend': self.ports['frontend']}))['ok'])

    async def test_truncation_and_size_limits(self):
        self.mode = {'postgres': b'X', 'backend': b'HTTP/1.0 200 OK\r\n\r\n' + b'x'*4100,
                     'orchestrator': b'HTTP/1.0 200 OK\r\n\r\n[', 'frontend': b'aborted'}
        states = {c['service']:c['state'] for c in (await sample(self.ports))['checks']}
        self.assertEqual(states, {'backend':'unexpected', 'postgres':'unexpected', 'redis':'ok',
                                  'orchestrator':'unavailable','frontend':'unavailable'})


if __name__ == '__main__':
    unittest.main()
