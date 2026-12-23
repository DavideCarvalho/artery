#!/usr/bin/env python3
"""Run the tests of artery.media.s3 with their servers, from the workspace root:

    python3 -I packages/artery-media-s3/testing/run.py [path/to/versitygw]

Without the path of a real S3 server only the fake one is used. Both listen on 127.0.0.1.
"""
import os
import socket
import subprocess
import sys
import tempfile
import time


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(port):
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), 0.2).close()
            return
        except OSError:
            time.sleep(0.05)
    sys.exit(f"nothing listens on {port}")


here = os.path.dirname(os.path.abspath(__file__))
env = dict(os.environ)
running = []
with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as data:
    try:
        port = free_port()
        running.append(subprocess.Popen([sys.executable, "-I", os.path.join(here, "fake_s3.py"), str(port)],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        wait_for(port)
        env["ARTERY_S3_FAKE"] = f"http://127.0.0.1:{port}"
        if len(sys.argv) > 1:
            port = free_port()
            # A top folder of the gateway's directory is a bucket.
            os.makedirs(os.path.join(data, "artery-test"))
            running.append(subprocess.Popen(
                [sys.argv[1], "--port", f"127.0.0.1:{port}", "posix", data],
                env=dict(env, ROOT_ACCESS_KEY="test-access", ROOT_SECRET_KEY="test-secret-test-secret"),
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
            wait_for(port)
            env.update(ARTERY_S3_ENDPOINT=f"http://127.0.0.1:{port}", ARTERY_S3_BUCKET="artery-test",
                       ARTERY_S3_ACCESS_KEY="test-access", ARTERY_S3_SECRET_KEY="test-secret-test-secret")
        code = subprocess.call(["blood", "test", "packages/artery-media-s3"], env=env)
    finally:
        for p in running:
            p.terminate()
            p.wait()
sys.exit(code)
