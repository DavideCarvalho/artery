#!/usr/bin/env python3
"""Several processes of the example app on one database, hammered and killed with -9.

    proof.py BINARY sqlite:/path/to/new.db
    proof.py BINARY postgres://user:password@127.0.0.1:port/empty_database

With `REDIS_URL` set the stores are in Redis, and the database has only the app's tables. The
Redis must be one for tests: the keys under `state-example:` are removed.

The database must be new. Only the standard library, and `psql` for PostgreSQL.
"""
import atexit
import concurrent.futures as futures
import json
import os
import random
import signal
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request

BINARY = os.path.abspath(sys.argv[1])
TARGET = sys.argv[2]
SQLITE = TARGET.startswith("sqlite:")
ENV = dict(os.environ)
if SQLITE:
    ENV["DATABASE"] = TARGET[len("sqlite:"):]
    ENV.pop("DATABASE_URL", None)
else:
    ENV["DATABASE_URL"] = TARGET

REDIS = ENV.get("REDIS_URL", "")
servers = {}
ports = {}
failed = []


@atexit.register
def stop_all():
    for process in list(servers.values()):
        process.kill()


def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name + ("  " + detail if detail else ""), flush=True)
    if not ok:
        failed.append(name)


def query(text):
    if SQLITE:
        with sqlite3.connect(ENV["DATABASE"], timeout=30) as db:
            return [[str(v) for v in row] for row in db.execute(text)]
    out = subprocess.run(["psql", TARGET, "-Atc", text], capture_output=True, text=True, check=True).stdout
    return [line.split("|") for line in out.splitlines()]


def redis(*args):
    return subprocess.run(["redis-cli", "-u", REDIS, *args], capture_output=True, text=True, check=True).stdout.splitlines()


def redis_keys(part):
    return redis("--scan", "--pattern", "state-example:" + part + "*")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start(n):
    port = free_port()
    process = subprocess.Popen([BINARY], env={**ENV, "PORT": str(port)}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    servers[n] = process
    ports[n] = port
    for _ in range(200):
        try:
            socket.create_connection(("127.0.0.1", port), 0.2).close()
            return
        except OSError:
            time.sleep(0.02)
    raise SystemExit("a server did not start")


def kill(n):
    process = servers.pop(n)
    process.send_signal(signal.SIGKILL)
    process.wait()


def ask(n, method, path, body=None, cookie=None, timeout=60):
    """(status, headers, parsed body); status 0 when the process went away."""
    request = urllib.request.Request("http://127.0.0.1:%d%s" % (ports[n], path), method=method)
    if body is not None:
        request.data = json.dumps(body).encode()
        request.add_header("content-type", "application/json")
    elif method == "POST":
        request.data = b""
    if cookie:
        request.add_header("cookie", cookie)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as answer:
            return answer.status, answer.headers, json.loads(answer.read() or "null")
    except urllib.error.HTTPError as error:
        return error.code, error.headers, None
    except (OSError, KeyError, ValueError, Exception):
        return 0, {}, None


def together(calls, width=64):
    with futures.ThreadPoolExecutor(width) as pool:
        return [f.result() for f in [pool.submit(call) for call in calls]]


def cookie_of(headers):
    return (headers.get("set-cookie") or "").split(";")[0]


def computes():
    return int(query("select count(*) from computes")[0][0])


subprocess.run([BINARY, "migrate"], env=ENV, check=True)
if REDIS:
    for key in redis_keys(""):
        redis("del", key)
for n in range(4):
    start(n)

# ---- cache ----
before = computes()
got = together([lambda i=i: ask(i % 4, "GET", "/posts?ms=500") for i in range(32)], 32)
check("cache: 32 requests to 4 processes compute once", computes() - before == 1 and all(g[0] == 200 for g in got),
      "computed %d, statuses %s" % (computes() - before, sorted({g[0] for g in got})))

time.sleep(2.2)
before = computes()


def timed(i):
    at = time.time()
    status = ask(i % 4, "GET", "/posts?ms=1500")[0]
    return status, time.time() - at


got = together([lambda i=i: timed(i) for i in range(32)], 32)
slow = [t for _, t in got if t > 1.0]
check("cache: once expired one computes and the others get the old value",
      computes() - before == 1 and len(slow) == 1 and all(s == 200 for s, _ in got),
      "computed %d, waited %d, the rest at most %.0f ms" % (computes() - before, len(slow), 1000 * max(t for _, t in got if t <= 1.0)))

ask(0, "POST", "/posts", {"title": "hello"})
status, _, posts = ask(1, "GET", "/posts")
check("cache: a write in one process is seen by another", status == 200 and posts and posts[0]["title"] == "hello")

# ---- limits ----
for user in ("ana", "bob", "cal"):
    got = together([lambda i=i: ask(i % 4, "POST", "/comments/" + user) for i in range(120)])
    passed = sum(g[0] == 201 for g in got)
    refused = [g for g in got if g[0] == 429]
    check("limit: 120 at once on 4 processes, exactly 3 pass (%s)" % user,
          passed == 3 and len(refused) == 117 and all(0 < int(g[1].get("retry-after", 0)) <= 60 for g in refused),
          "passed %d, 429 %d" % (passed, len(refused)))

# ---- locks ----
got = together([lambda i=i: ask(i % 4, "POST", "/invoices/1/send?ms=5") for i in range(80)], 32)
done = sum(g[0] == 200 for g in got)
sent = int(query("select sent from invoices where id = 1")[0][0])
check("lock: 80 senders, none lost", done == 80 and sent == 80, "answered %d, counted %d" % (done, sent))


def fences_grow(invoice):
    fences = [int(r[0]) for r in query("select fence from sends where invoice = %d order by id" % invoice)]
    return all(a < b for a, b in zip(fences, fences[1:]))


check("lock: fencing numbers only grow", fences_grow(1))

# ---- sessions ----
status, headers, _ = ask(0, "POST", "/login", {"user": "ana"})
ana = cookie_of(headers)
if REDIS:
    stored = [[key, redis("hget", key, "d")] for key in redis_keys("session:")]
else:
    stored = query("select id_hash, data from artery_state_sessions")
check("session: signed in on one process, known on another", status == 200 and ask(1, "GET", "/me", cookie=ana)[2] == {"user": "ana"})
check("session: the id is not in the store", bool(stored) and ana.split("=")[1] not in json.dumps(stored))
again = cookie_of(ask(2, "POST", "/login", {"user": "ana"}, cookie=ana)[1])
check("session: signing in again changes the id and ends the old one",
      again != ana and ask(3, "GET", "/me", cookie=ana)[0] == 401 and ask(3, "GET", "/me", cookie=again)[0] == 200)
other = cookie_of(ask(1, "POST", "/login", {"user": "ana"})[1])
ask(2, "POST", "/logout/everywhere", cookie=again)
check("session: sign out everywhere reaches every process",
      all(ask(n, "GET", "/me", cookie=c)[0] == 401 for n in range(4) for c in (again, other)))

# ---- kill -9 ----
with futures.ThreadPoolExecutor(8) as pool:
    time.sleep(2.2)
    ask(1, "GET", "/posts")
    ask(0, "POST", "/posts", {"title": "forces a new computation"})
    first = pool.submit(ask, 0, "GET", "/posts?ms=20000")
    time.sleep(1)
    kill(0)
    at = time.time()
    status = ask(1, "GET", "/posts", timeout=60)[0]
    took = time.time() - at
    check("cache: the computing process is killed, another takes over after the lease",
          first.result()[0] == 0 and status == 200 and 20 < took < 40, "after %.0f s more (lease 30 s)" % took)
    start(0)

    holder = pool.submit(ask, 0, "POST", "/invoices/2/send?ms=20000")
    time.sleep(1)
    kill(0)
    at = time.time()
    status = ask(1, "POST", "/invoices/2/send")[0]
    took = time.time() - at
    check("lock: the holder is killed, the lock is free when its lease ends",
          holder.result()[0] == 0 and status == 200 and took < 3.5, "after %.1f s more (lease 3 s)" % took)
    start(0)

# Kills at random moments under load, over all four stores.
acknowledged = []
passes = {}
done = [0]
stop = [False]


def load(worker):
    round_ = 0
    while not stop[0]:
        round_ += 1
        n = random.randrange(4)
        kind = (worker + round_) % 4
        if kind == 0:
            if ask(n, "POST", "/invoices/3/send?ms=2", timeout=30)[0] == 200:
                done[0] += 1
        elif kind == 1:
            user = "k%d" % random.randrange(20)
            if ask(n, "POST", "/comments/" + user, timeout=30)[0] == 201:
                passes[user] = passes.get(user, 0) + 1
        elif kind == 2:
            status, headers, _ = ask(n, "POST", "/login", {"user": "u%d" % worker}, timeout=30)
            if status == 200:
                acknowledged.append((cookie_of(headers), "u%d" % worker))
        else:
            ask(n, "GET", "/posts", timeout=40)


with futures.ThreadPoolExecutor(24) as pool:
    running = [pool.submit(load, w) for w in range(24)]
    kills = 0
    until = time.time() + 30
    while time.time() < until:
        time.sleep(random.uniform(0.3, 1.2))
        n = random.randrange(4)
        kill(n)
        kills += 1
        start(n)
    stop[0] = True
    for f in running:
        f.result()

sent = int((query("select sent from invoices where id = 3") or [["0"]])[0][0])
rows = int(query("select count(*) from sends where invoice = 3")[0][0])
check("kill -9 x%d: the lock loses no update" % kills, sent == rows and sent >= done[0] and fences_grow(3),
      "counted %d, records %d, answered %d" % (sent, rows, done[0]))
check("kill -9: no key passes its limit", passes and max(passes.values()) <= 3 * 2,
      "most passes for one key %d in 30 s (3 a minute, and one window may have ended)" % max(passes.values()))
lost = [1 for c, u in acknowledged if ask(random.randrange(4), "GET", "/me", cookie=c)[2] != {"user": u}]
check("kill -9: every session that was answered is there", not lost, "%d checked, %d missing" % (len(acknowledged), len(lost)))
got = together([lambda i=i: ask(i % 4, "GET", "/posts") for i in range(16)], 16)
check("kill -9: the cache answers afterwards", all(g[0] == 200 for g in got))
if SQLITE:
    check("kill -9: the file is whole", query("pragma integrity_check") == [["ok"]])

for n in list(servers):
    kill(n)
print("FAILED: " + ", ".join(failed) if failed else "all passed")
sys.exit(1 if failed else 0)
