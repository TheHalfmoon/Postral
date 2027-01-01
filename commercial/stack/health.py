"""Local Postral dependency check. Emit only bounded status labels and timings."""
import argparse
import asyncio
import datetime
import json
import time

HOST = "127.0.0.1"
SERVICES = {"frontend": 4200, "backend": 3000, "orchestrator": 3002,
            "postgres": 5432, "redis": 6379}


async def exchange(service, reader, writer):
    if service == "redis":
        writer.write(b"*1\r\n$4\r\nPING\r\n")
        await writer.drain()
        return await reader.readline() == b"+PONG\r\n"
    if service == "postgres":
        # PostgreSQL SSLRequest asks whether TLS is available. No login or SQL.
        writer.write(bytes.fromhex("0000000804d2162f"))
        await writer.drain()
        return await reader.readexactly(1) in (b"S", b"N")
    route = {"frontend": "/auth/login", "backend": "/auth/can-register",
             "orchestrator": "/health/status"}[service]
    writer.write((f"GET {route} HTTP/1.0\r\nHost: {HOST}:{SERVICES[service]}\r\n"
                  "Accept-Language: en\r\nConnection: close\r\n\r\n").encode("ascii"))
    await writer.drain()
    headers = await reader.readuntil(b"\r\n\r\n")
    if headers.split(b"\r\n", 1)[0].split()[:2] not in (
        [b"HTTP/1.0", b"200"], [b"HTTP/1.1", b"200"]
    ):
        return False
    # The lab serves uncompressed bodies over HTTP/1.0. A valid header
    # alone is not proof the login page finished rendering.
    fields = {}
    for line in headers.split(b"\r\n")[1:]:
        if not line:
            continue
        key, sep, value = line.partition(b":")
        key = key.lower()
        if not sep or key in fields and key in (b"content-length", b"content-type"):
            return False
        fields[key] = value.strip()
    if b"transfer-encoding" in fields:
        return False
    limit = 2 * 1024 * 1024 if service == "frontend" else 4096
    body = bytearray()
    while len(body) <= limit:
        chunk = await reader.read(16384)
        if not chunk:
            if b"content-length" in fields and fields[b"content-length"] != str(len(body)).encode():
                return False
            if service == "frontend":
                media = fields.get(b"content-type", b"").split(b";")[0].strip().lower()
                return (media == b"text/html" and b"Postral Login" in body
                        and b"/_next/static/" in body and b'id="__next_error__"' not in body
                        and b"</html>" in body)
            data = json.loads(body)
            if not isinstance(data, dict):
                return False
            if service == "backend":
                return isinstance(data.get("register"), bool)
            return data.get("status") == "ok"
        body.extend(chunk)
    return False


async def probe(service, port, timeout):
    async def check():
        reader, writer = await asyncio.open_connection(HOST, port, limit=16384)
        try:
            return await exchange(service, reader, writer)
        finally:
            writer.close()

    start = time.monotonic()
    try:
        state = "ok" if await asyncio.wait_for(check(), timeout) else "unexpected"
    except asyncio.TimeoutError:
        state = "timeout"
    except (OSError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, ValueError, RecursionError):
        state = "unavailable"
    return {"service": service, "state": state, "ms": round(1000 * (time.monotonic() - start))}


async def sample(ports=SERVICES, timeout=5):
    checks = await asyncio.gather(*(probe(k, v, timeout) for k, v in ports.items()))
    return {"time": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "ok": all(c["state"] == "ok" for c in checks), "checks": checks}


async def monitor(interval):
    while True:
        result = await sample()
        print(json.dumps(result, separators=(",", ":")), flush=True)
        if not interval:
            return 0 if result["ok"] else 1
        await asyncio.sleep(interval)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--interval", type=int, default=0, help="Seconds between checks, 0 runs once")
    options = parser.parse_args()
    if options.interval != 0 and not 5 <= options.interval <= 3600:
        parser.error("Use 0 or an interval of 5 to 3600 seconds")
    raise SystemExit(asyncio.run(monitor(options.interval)))
