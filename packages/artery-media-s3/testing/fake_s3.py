#!/usr/bin/env python3
"""A server that looks like S3 and fails, cuts and lies, for `hostile_tests.blood`.

What it does with a request comes from a word in the key: `private/<word>/<name>`.
Signatures are not checked here: a real S3 server does that in `live_tests.blood`.
"""
import collections
import hashlib
import re
import socketserver
import sys
import threading
import time
from urllib.parse import unquote

objects = {}
uploads = {}
upload_keys = {}
seen = collections.Counter()
lock = threading.Lock()


def etag(number, data):
    return f'"p{number}-{hashlib.md5(data).hexdigest()}"'


class Handler(socketserver.StreamRequestHandler):
    def read_request(self):
        line = self.rfile.readline(65536).decode("latin-1").split()
        if len(line) != 3:
            return None
        headers = {}
        while True:
            h = self.rfile.readline(65536).decode("latin-1")
            if h in ("\r\n", "\n", ""):
                break
            name, _, value = h.partition(":")
            headers[name.strip().lower()] = value.strip()
        body = self.rfile.read(int(headers.get("content-length", "0")))
        return line[0], line[1], headers, body

    def answer(self, status, body=b"", headers=None, length=None, head=False):
        out = [f"HTTP/1.1 {status} X", "Connection: close"]
        # A 204 has no body, and says nothing about one.
        if status != 204:
            out.append(f"Content-Length: {len(body) if length is None else length}")
        out += [f"{k}: {v}" for k, v in (headers or {}).items()]
        self.wfile.write(("\r\n".join(out) + "\r\n\r\n").encode("latin-1") + (b"" if head else body))

    def error(self, status, code, head=False):
        self.answer(status, f"<Error><Code>{code}</Code><Message>no</Message></Error>".encode(), head=head)

    def handle(self):
        got = self.read_request()
        if got is None:
            return
        method, target, headers, body = got
        path, _, query = target.partition("?")
        params = dict(p.partition("=")[::2] for p in query.split("&") if p)
        parts = path.split("/", 2)
        key = parts[2] if len(parts) > 2 else ""
        head = method == "HEAD"
        if "authorization" not in headers and "X-Amz-Signature" not in params:
            return self.error(403, "AccessDenied", head)
        if key == "__seen":
            return self.answer(200, str(seen[params.get("of", "")]).encode())
        if not key:
            if "uploads" in params:
                return self.open_uploads(params)
            return self.list(params)
        word = key.split("/")[1] if key.count("/") >= 1 else ""
        step = "complete" if method == "POST" and "uploadId" in params else method
        with lock:
            seen[f"{step}:{key}"] += 1
            n = seen[f"{step}:{key}"]

        if word == "flaky" and n <= 2:
            return self.error(503, "SlowDown", head)
        if word == "down":
            return self.error(500, "InternalError", head)
        if word == "denied":
            return self.error(403, "AccessDenied", head)
        if word == "drop" and n == 1:
            return
        if word == "cut" and method == "GET" and n == 1:
            return self.answer(200, b"0123", length=10)
        if word == "alwayscut" and method == "GET":
            return self.answer(200, b"0123", length=10)
        if word == "stall":
            time.sleep(3)
            return
        if word == "garbage":
            self.wfile.write(b"this is not HTTP\r\n\r\n")
            return
        if word == "redirect":
            return self.answer(307, headers={"Location": "http://127.0.0.1:1/elsewhere"})
        if word == "huge" and method == "GET":
            return self.answer(200, b"x" * 200_000)
        if word == "nolength" and head:
            self.wfile.write(b"HTTP/1.1 200 X\r\nConnection: close\r\n\r\n")
            return
        if word == "timeout400" and n == 1:
            return self.error(400, "RequestTimeout", head)

        if method == "POST" and "uploads" in params:
            with lock:
                uid = f"u{len(upload_keys) + 1}"
                uploads[uid] = {}
                upload_keys[uid] = key
            return self.answer(200, f"<InitiateMultipartUploadResult><UploadId>{uid}</UploadId></InitiateMultipartUploadResult>".encode())
        if "partNumber" in params:
            if word == "badpart" and params["partNumber"] == "2":
                return self.error(403, "AccessDenied")
            if word == "gone" or params["uploadId"] not in uploads:
                return self.error(404, "NoSuchUpload")
            uploads[params["uploadId"]][int(params["partNumber"])] = body
            return self.answer(200, headers={"ETag": etag(params["partNumber"], body)})
        if method == "POST" and "uploadId" in params:
            uid = params["uploadId"]
            if uid not in uploads:
                return self.error(404, "NoSuchUpload")
            if word == "saysno":
                return self.answer(200, b"<Error><Code>InternalError</Code></Error>")
            # Only the parts named, each as it is now, in rising order: what S3 does.
            named = re.findall(r"<PartNumber>(\d+)</PartNumber><ETag>(.*?)</ETag>", body.decode())
            numbers = [int(n) for n, _ in named]
            parts = uploads[uid]
            if not named or numbers != sorted(set(numbers)) or any(
                    int(n) not in parts or tag.replace("&quot;", '"') != etag(n, parts[int(n)]) for n, tag in named):
                return self.error(400, "InvalidPart")
            if any(len(parts[n]) < 5 * 1024 * 1024 for n in numbers[:-1]):
                return self.error(400, "EntityTooSmall")
            objects[key] = b"".join(parts[n] for n in numbers)
            del uploads[uid]
            if word == "lostcomplete":
                return
            return self.answer(200, b"<CompleteMultipartUploadResult></CompleteMultipartUploadResult>")
        if method == "DELETE" and "uploadId" in params:
            with lock:
                uploads.pop(params["uploadId"], None)
                seen[f"abort:{key}"] += 1
            return self.answer(204)
        if method == "PUT":
            if "x-amz-copy-source" in headers:
                if word == "saysno":
                    return self.answer(200, b"<Error><Code>InternalError</Code></Error>")
                source = headers["x-amz-copy-source"].split("/", 2)[2]
                if source not in objects:
                    return self.error(404, "NoSuchKey")
                objects[key] = objects[source]
                return self.answer(200, b"<CopyObjectResult></CopyObjectResult>")
            objects[key] = body
            return self.answer(200)
        if method == "DELETE":
            objects.pop(key, None)
            return self.answer(204)
        if key not in objects:
            return self.error(404, "NoSuchKey", head)
        return self.answer(200, objects[key], head=head)

    def open_uploads(self, params):
        prefix = unquote(params.get("prefix", ""))
        with lock:
            found = sorted((upload_keys[uid], uid) for uid in uploads)
        body = "".join(f"<Upload><Key>{k}</Key><UploadId>{uid}</UploadId></Upload>" for k, uid in found if k.startswith(prefix))
        self.answer(200, f"<ListMultipartUploadsResult>{body}<IsTruncated>false</IsTruncated></ListMultipartUploadsResult>".encode())

    def list(self, params):
        prefix = params.get("prefix", "")
        after = params.get("start-after", "")
        page = "<ListBucketResult>{}<IsTruncated>{}</IsTruncated></ListBucketResult>"
        item = "<Contents><Key>{}</Key></Contents>"
        if prefix.startswith("empty"):
            return self.answer(200, page.format("", "true").encode())
        if prefix.startswith("loop"):
            return self.answer(200, page.format(item.format("loop/public/a"), "true").encode())
        if prefix.startswith("other"):
            return self.answer(200, page.format(item.format("elsewhere/x"), "false").encode())
        if prefix.startswith("html"):
            return self.answer(200, b"<html>a captive portal</html>")
        if prefix.startswith("paged"):
            # One key a page, though more were asked for.
            keys = [f"paged/public/{c}" for c in "abc"]
            left = [k for k in keys if k > after.replace("%2F", "/")]
            return self.answer(200, page.format("".join(item.format(k) for k in left[:1]), "true" if len(left) > 1 else "false").encode())
        return self.answer(200, page.format("", "false").encode())


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    with Server(("127.0.0.1", int(sys.argv[1])), Handler) as server:
        server.serve_forever()
