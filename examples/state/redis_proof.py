#!/usr/bin/env python3
"""What the example does while its Redis is killed, hung and started again.

    redis_proof.py BINARY PORT EMPTY_FOLDER

It starts its own `redis-server` on 127.0.0.1:PORT and refuses a port where something already
listens. The app's own tables are in a SQLite file in the folder. Only the standard library.
"""
import atexit
import json
import os
import signal
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

BINARY = os.path.abspath(sys.argv[1])
REDIS_PORT = int(sys.argv[2])
FOLDER = os.path.abspath(sys.argv[3])

apps = []
ports = []
failed = []
server = None


def listening(port):
    try:
        socket.create_connection(("127.0.0.1", port), 0.2).close()
        return True
    except OSError:
        return False


if REDIS_PORT == 6379 or listening(REDIS_PORT):
    raise SystemExit("give a port for a Redis of this proof: nothing may be listening there")

ENV = {**os.environ, "DATABASE": os.path.join(FOLDER, "app.db"), "REDIS_URL": "redis://127.0.0.1:%d" % REDIS_PORT}
ENV.pop("DATABASE_URL", None)


def start_redis(*extra):
    global server
    server = subprocess.Popen(
        ["redis-server", "--port", str(REDIS_PORT), "--bind", "127.0.0.1", "--dir", FOLDER, "--save", "", *extra],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(200):
        if listening(REDIS_PORT):
            time.sleep(0.1)
            return
        time.sleep(0.02)
    raise SystemExit("redis-server did not start")


def kill_redis():
    server.kill()
    server.wait()


@atexit.register
def stop_all():
    for process in apps:
        process.kill()
    if server and server.poll() is None:
        server.send_signal(signal.SIGCONT)
        server.kill()


def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("  " + detail if detail else ""), flush=True)
    if not ok:
        failed.append(name)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def ask(n, method, path, body=None, cookie=None):
    request = urllib.request.Request("http://127.0.0.1:%d%s" % (ports[n], path), method=method)
    if body is not None:
        request.data = json.dumps(body).encode()
        request.add_header("content-type", "application/json")
    elif method == "POST":
        request.data = b""
    if cookie:
        request.add_header("cookie", cookie)
    at = time.time()
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:
            return answer.status, answer.headers, json.loads(answer.read() or "null"), time.time() - at
    except urllib.error.HTTPError as error:
        return error.code, error.headers, None, time.time() - at


def login(n, user):
    status, headers, _, _ = ask(n, "POST", "/login", {"user": user})
    assert status == 200, status
    return (headers.get("set-cookie") or "").split(";")[0]


def fence(n, invoice):
    status, _, body, _ = ask(n, "POST", "/invoices/%d/send" % invoice)
    return (status, body["fence"] if body else 0)


def statuses(cookie):
    """One of each: cached read, limit, lock, session."""
    return [ask(0, "GET", "/posts")[0], ask(0, "POST", "/comments/eve")[0], ask(0, "POST", "/invoices/9/send")[0],
            ask(0, "GET", "/me", cookie=cookie)[0]]


start_redis()
subprocess.run([BINARY, "migrate"], env=ENV, check=True)
for _ in range(2):
    ports.append(free_port())
    apps.append(subprocess.Popen([BINARY], env={**ENV, "PORT": str(ports[-1])}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
for port in ports:
    for _ in range(200):
        if listening(port):
            break
        time.sleep(0.02)

ana = login(0, "ana")
check("with Redis: all four work", statuses(ana) == [200, 201, 200, 200])
_, before = fence(1, 1)

kill_redis()
got = statuses(ana)
check("killed: the cached read is computed, limit, lock and session answer 503", got == [200, 503, 503, 503], "%s" % got)
status, headers, _, _ = ask(0, "GET", "/me", cookie=ana)
check("killed: the session is not said to be signed out, and may be asked again",
      status == 503 and headers.get("retry-after") == "1" and not headers.get("set-cookie"))
status = ask(0, "POST", "/posts", {"title": "while away"})[0]
check("killed: what must forget a cached value answers 503", status == 503, "%d" % status)
took = [ask(i % 2, "GET", "/me", cookie=ana)[3] for i in range(40)]
check("killed: a request costs almost nothing", max(took) < 0.2, "worst %.0f ms" % (1000 * max(took)))

start_redis()
time.sleep(1.2)
got = [ask(0, "GET", "/posts")[0], ask(1, "GET", "/me", cookie=ana)[0]]
check("back, empty: the app reconnects by itself; what Redis held is gone, so signed out", got == [200, 401], "%s" % got)
ana = login(0, "ana")
status, after = fence(0, 1)
check("back, empty: the fence still grows", status == 200 and after > before, "%d then %d" % (before, after))

# Connections that have been quiet for a while ask for a sign of life first.
time.sleep(1.5)
server.send_signal(signal.SIGSTOP)
first = [ask(0, "GET", "/me", cookie=ana) for _ in range(12)]
slow = max(a[3] for a in first)
check("hung: 503 after about the timeout at most", all(a[0] == 503 for a in first) and slow < 1.5,
      "worst %.2f s, %d of 12 at once" % (slow, sum(a[3] < 0.05 for a in first)))
status, _, _, took = ask(0, "GET", "/posts")
check("hung: the cached read is still computed", status == 200 and took < 2.5, "%.2f s" % took)
server.send_signal(signal.SIGCONT)
time.sleep(1.2)
got = [ask(n, "GET", "/me", cookie=ana)[0] for n in (0, 1, 0, 1)]
check("goes on: the same sessions", got == [200] * 4, "%s" % got)

kill_redis()
start_redis("--appendonly", "yes", "--appendfsync", "always")
time.sleep(1.2)
ana = login(0, "ana")
ask(0, "POST", "/comments/bo"), ask(0, "POST", "/comments/bo"), ask(0, "POST", "/comments/bo")
_, before = fence(0, 2)
kill_redis()
start_redis("--appendonly", "yes", "--appendfsync", "always")
time.sleep(1.2)
got = [ask(1, "GET", "/me", cookie=ana)[0], ask(1, "POST", "/comments/bo")[0]]
check("appendfsync always: the session and the used-up limit survive kill -9", got == [200, 429], "%s" % got)
status, after = fence(1, 2)
check("appendfsync always: the fence grows", status == 200 and after > before)

# Holders overtaken because Redis forgot the lock: the fence is what saves the writes.
kill_redis()
start_redis()
time.sleep(1.2)
slow_one = []
thread = threading.Thread(target=lambda: slow_one.append(ask(0, "POST", "/invoices/5/send?ms=2500")))
thread.start()
time.sleep(0.5)
kill_redis()
start_redis()
time.sleep(1.2)
status, later = fence(1, 5)
thread.join()
with sqlite3.connect(ENV["DATABASE"]) as db:
    sends = db.execute("select fence from sends where invoice = 5").fetchall()
check("lock forgotten by a restart: a second holder gets in, and the first one's write is refused",
      status == 200 and slow_one[0][0] != 200 and sends == [(later,)],
      "second %d, first %d, %d write" % (status, slow_one[0][0], len(sends)))

print("FAILED: " + ", ".join(failed) if failed else "all passed")
sys.exit(1 if failed else 0)
