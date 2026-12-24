#!/usr/bin/env python3
"""Several processes of the live example on one Redis: order, replay, `kill -9` and hangs.

    proof.py BINARY PORT EMPTY_FOLDER

It starts its own `redis-server` on 127.0.0.1:PORT, to kill and to stop it, and refuses a port
where something already listens. Run it from the repository. Only the standard library.
"""
import atexit
import base64
import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

BINARY = os.path.abspath(sys.argv[1])
REDIS_PORT = int(sys.argv[2])
FOLDER = os.path.abspath(sys.argv[3])
PAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "live.html")
TOKEN = "a-token-for-this-proof-only"
ROOM = "chat/lobby"

apps = {}
ports = {}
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


def start_redis(*extra):
    global server
    server = subprocess.Popen(
        ["redis-server", "--port", str(REDIS_PORT), "--bind", "127.0.0.1", "--dir", FOLDER, "--save", "", *extra],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(200):
        if listening(REDIS_PORT):
            return
        time.sleep(0.02)
    raise SystemExit("redis-server did not start")


def kill_redis():
    server.kill()
    server.wait()


@atexit.register
def stop_all():
    for process in list(apps.values()):
        process.send_signal(signal.SIGCONT)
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


def start(n, **env):
    port = free_port()
    apps[n] = subprocess.Popen(
        [BINARY], env={**os.environ, "PORT": str(port), "LIVE_TOKEN": TOKEN, "LIVE_PAGE": PAGE,
                       "REDIS_URL": "redis://127.0.0.1:%d" % REDIS_PORT, **env},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ports[n] = port
    for _ in range(200):
        if listening(port):
            time.sleep(0.4)  # the first read of the stream
            return
        time.sleep(0.02)
    raise SystemExit("a server did not start")


def publish(n, data, topic=ROOM, timeout=10):
    """The status, and the id when it was taken."""
    request = urllib.request.Request(
        "http://127.0.0.1:%d/publish?topic=%s" % (ports[n], topic), data=data.encode(), method="POST",
        headers={"authorization": "Bearer " + TOKEN})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as answer:
            return answer.status, json.loads(answer.read())["id"]
    except urllib.error.HTTPError as error:
        return error.code, 0
    except OSError:
        return 0, 0


class Listener:
    """What one client hears, collected by a thread: events as (id, data), and gaps."""

    def __init__(self):
        self.events = []
        self.gaps = 0
        self.last = None
        self.closed = False
        self.ready = threading.Event()

    def wait(self, count, seconds=10):
        until = time.time() + seconds
        while len(self.events) < count and time.time() < until:
            time.sleep(0.01)
        return [data for _, data in self.events]

    def until(self, test, seconds=10):
        end = time.time() + seconds
        while not test() and time.time() < end:
            time.sleep(0.01)
        return test()


class Stream(Listener):
    """A server-sent events client."""

    def __init__(self, n, topic=ROOM, last=None):
        super().__init__()
        self.last = last
        self.sock = socket.create_connection(("127.0.0.1", ports[n]))
        again = "Last-Event-ID: %d\r\n" % last if last is not None else ""
        self.sock.sendall(("GET /events?topic=%s HTTP/1.1\r\nHost: x\r\n%s\r\n" % (topic, again)).encode())
        threading.Thread(target=self.read, daemon=True).start()
        self.ready.wait(5)

    def read(self):
        name, data, ident = "", None, None
        try:
            for raw in self.sock.makefile("rb"):
                line = raw.decode(errors="replace").rstrip("\r\n")
                if line.startswith("id: "):
                    ident = int(line[4:])
                elif line.startswith("event: "):
                    name = line[7:]
                elif line.startswith("data: "):
                    data = json.loads(line[6:])
                elif line.startswith("retry: "):
                    self.ready.set()
                elif line == "":
                    if ident is not None:
                        self.last = ident
                    if name == "artery:gap":
                        self.gaps += 1
                    elif data is not None:
                        self.events.append((ident, data["data"]))
                    name, data, ident = "", None, None
        except (OSError, ValueError):
            pass
        self.closed = True

    def close(self):
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


class Socket(Listener):
    """A WebSocket client, as small as this needs."""

    def __init__(self, n, after=None):
        super().__init__()
        self.sock = socket.create_connection(("127.0.0.1", ports[n]))
        query = "name=ana" + ("&after=%d" % after if after is not None else "")
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((
            "GET /ws?%s HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n\r\n" % (query, key)).encode())
        self.file = self.sock.makefile("rb")
        while self.file.readline() not in (b"\r\n", b""):
            pass
        threading.Thread(target=self.read, daemon=True).start()
        self.ready.wait(5)

    def read(self):
        try:
            while True:
                head = self.file.read(2)
                if len(head) < 2:
                    break
                size = head[1] & 127
                if size == 126:
                    size = int.from_bytes(self.file.read(2), "big")
                elif size == 127:
                    size = int.from_bytes(self.file.read(8), "big")
                body = self.file.read(size)
                if head[0] & 15 == 8:
                    break
                if head[0] & 15 != 1:
                    continue
                said = json.loads(body)
                if said["op"] == "subscribed":
                    self.last = said["id"]
                    self.ready.set()
                elif said["op"] == "gap":
                    self.gaps += 1
                elif said["op"] == "event":
                    self.last = said["id"]
                    self.events.append((said["id"], said["data"]))
        except (OSError, ValueError):
            pass
        self.closed = True

    def say(self, text):
        payload = json.dumps({"op": "message", "data": text}).encode()
        mask = os.urandom(4)
        size = bytes([0x80 | len(payload)]) if len(payload) < 126 else bytes([0x80 | 126]) + len(payload).to_bytes(2, "big")
        self.sock.sendall(bytes([0x81]) + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def close(self):
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def ordered(listener):
    ids = [i for i, _ in listener.events]
    return all(a < b for a, b in zip(ids, ids[1:]))


start_redis()
for n in range(3):
    start(n)

# ---- order ----
heard = [Stream(n) for n in range(3)] + [Socket(n) for n in range(3)]
other = Stream(1, topic="chat/other")


def sender(worker):
    for i in range(100):
        publish((worker + i) % 3, "w%d:%d" % (worker, i))


threads = [threading.Thread(target=sender, args=(w,)) for w in range(4)]
for t in threads:
    t.start()
for t in threads:
    t.join()
publish(0, "elsewhere", topic="chat/other")
for listener in heard:
    listener.wait(400)
first = [d for _, d in heard[0].events]
check("order: 400 events from 3 processes reach 6 listeners on all of them",
      all(len(x.events) == 400 for x in heard), "heard %s" % [len(x.events) for x in heard])
check("order: every listener hears them in the same order, ids growing",
      all([d for _, d in x.events] == first and ordered(x) for x in heard))
check("order: what one sender sent one after another stays so",
      all([d for d in first if d.startswith("w%d:" % w)] == ["w%d:%d" % (w, i) for i in range(100)] for w in range(4)))
check("topics: only its own", other.wait(1) == ["elsewhere"])
heard[3].say("hello")
check("socket: what a client says on one process is heard on the others",
      all(x.wait(401)[-1:] == ["ana: hello"] for x in heard))

# How long from the request to a listener on another process.
took = []
for i in range(60):
    before = len(heard[2].events)
    at = time.perf_counter()
    publish(0, "t%d" % i)
    while len(heard[2].events) == before and time.perf_counter() - at < 2:
        time.sleep(0.0005)
    took.append((time.perf_counter() - at) * 1000)
    time.sleep(0.013)
took.sort()
print("      publish on one process to a listener on another: median %.0f ms, worst %.0f ms" % (took[30], took[-1]))

# ---- replay ----
for listener in heard[1:]:
    listener.close()
gone_stream, gone_socket = Stream(0), Socket(0)
publish(1, "seen")
gone_stream.wait(1), gone_socket.wait(1)
gone_stream.close(), gone_socket.close()
missed = ["m%d" % i for i in range(30)]
for data in missed:
    publish(2, data)
back = Stream(1, last=gone_stream.last)
back_socket = Socket(2, after=gone_socket.last)
check("replay: a stream that comes back to another process gets what it missed",
      back.wait(30) == missed and back.gaps == 0, "got %d, gaps %d" % (len(back.events), back.gaps))
check("replay: a socket too", back_socket.wait(30) == missed and back_socket.gaps == 0,
      "got %d, gaps %d" % (len(back_socket.events), back_socket.gaps))
start(3)
fresh = Stream(3, last=gone_stream.last)
check("replay: a process started afterwards has them", fresh.wait(30) == missed and fresh.gaps == 0,
      "got %d, gaps %d" % (len(fresh.events), fresh.gaps))

# ---- kill -9 of the app ----
victim = Stream(0)
publish(1, "before")
victim.wait(1)
apps.pop(0).kill()
while_dead = ["k%d" % i for i in range(20)]
for data in while_dead:
    publish(1, data)
check("kill -9 of an app: its streams see the connection end", victim.until(lambda: victim.closed))
moved = Stream(2, last=victim.last)
check("kill -9 of an app: nothing is lost for who comes back to another", moved.wait(20) == while_dead and moved.gaps == 0,
      "got %d" % len(moved.events))
start(0)

# ---- a Redis that hangs ----
waiting = Stream(0)
server.send_signal(signal.SIGSTOP)
times = []
for i in range(8):
    at = time.time()
    status = publish(1, "hung%d" % i, timeout=20)[0]
    times.append((status, time.time() - at))
    time.sleep(0.3)
at = time.time()
with urllib.request.urlopen("http://127.0.0.1:%d/" % ports[1], timeout=10) as answer:
    page = answer.status
page_took = time.time() - at
check("hang: a publish fails 503 within about the timeout, and most at once",
      all(s == 503 for s, _ in times) and max(t for _, t in times) < 2.5 and sum(t < 0.1 for _, t in times) >= 3,
      "seconds %s" % [round(t, 2) for _, t in times])
check("hang: other requests are answered, and streams stay open", page == 200 and page_took < 0.5 and not waiting.closed,
      "page in %.0f ms" % (1000 * page_took))
server.send_signal(signal.SIGCONT)
time.sleep(1.5)
status = publish(1, "after the hang")[0]
waiting.until(lambda: "after the hang" in [d for _, d in waiting.events])
late = [d for _, d in waiting.events if d.startswith("hung")]
check("hang: it works again, with no new connections from the listeners", status == 200 and not waiting.closed)
print("      published while hung, answered 503, and delivered anyway afterwards: %d of 8" % len(late))

# ---- a process that falls behind what the stream keeps ----
for n in list(apps):
    apps.pop(n).kill()
kill_redis()
start_redis()
start(0, LIVE_KEEP="100")
start(1, LIVE_KEEP="100")
behind = Stream(1)
publish(0, "one")
behind.wait(1)
apps[1].send_signal(signal.SIGSTOP)
for i in range(600):
    publish(0, "flood%d" % i)
apps[1].send_signal(signal.SIGCONT)
check("trimmed past a process: it drops its listeners instead of skipping", behind.until(lambda: behind.closed))
again = Stream(1, last=behind.last)
check("trimmed past a process: who comes back is told of the gap", again.until(lambda: again.gaps == 1),
      "gaps %d, then %d events" % (again.gaps, len(again.events)))
for n in list(apps):
    apps.pop(n).kill()

# ---- kill -9 of Redis, nothing on disk ----
for n in range(2):
    start(n)
there = Stream(0)
_, high = publish(1, "old")
there.wait(1)
kill_redis()
time.sleep(0.5)
status = publish(1, "into the void")[0]
check("redis killed: publish is 503, the app and its streams stay", status == 503 and not there.closed and listening(ports[0]))
start_redis()
check("redis back empty: listeners are dropped so that they hear of the gap", there.until(lambda: there.closed, 15))
after_stream = Stream(0, last=there.last)
told = after_stream.until(lambda: after_stream.gaps == 1)
time.sleep(1.5)
status, ident = publish(1, "new world")
check("redis back empty: told of the gap, then events flow, with larger ids",
      told and status == 200 and ident > high and "new world" in after_stream.wait(1))

# ---- Redis with every write on disk, killed ----
for n in list(apps):
    apps.pop(n).kill()
kill_redis()
start_redis("--appendonly", "yes", "--appendfsync", "always")
for n in range(2):
    start(n)
there = Stream(0)
publish(1, "kept0")
there.wait(1)
kill_redis()
start_redis("--appendonly", "yes", "--appendfsync", "always")
time.sleep(1.5)
publish(1, "kept1")
check("redis with appendfsync always, killed: no gap and nobody dropped",
      there.wait(2) == ["kept0", "kept1"] and there.gaps == 0 and not there.closed)
start(2)
late_one = Stream(2, last=there.events[0][0])
check("redis with appendfsync always, killed: replay across it", late_one.wait(1) == ["kept1"] and late_one.gaps == 0)

# ---- a clean stop ----
for n, process in list(apps.items()):
    process.send_signal(signal.SIGTERM)
codes = []
for n in list(apps):
    try:
        codes.append(apps[n].wait(timeout=15))
        apps.pop(n)
    except subprocess.TimeoutExpired:
        codes.append("still running")
check("SIGTERM: every process ends, follower and all", codes == [0] * len(codes), "%s" % codes)

print("FAILED: " + ", ".join(failed) if failed else "all passed")
sys.exit(1 if failed else 0)
