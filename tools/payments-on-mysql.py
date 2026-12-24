#!/usr/bin/env python3
"""Run the whole test suite of artery.payments.sql on MySQL and MariaDB.

    ARTERY_MYSQL_URL_PAYMENTS='mysql://user:password@127.0.0.1:PORT/database?ssl-mode=disabled&allow-public-key-retrieval=true' \
    ARTERY_MARIADB_URL_PAYMENTS='mariadb://user:password@127.0.0.1:PORT/database?ssl-mode=disabled' \
        python3 tools/payments-on-mysql.py [words for `blood test`]

It copies the workspace into .tmp/payments-on-mysql, puts a scratch database of the server
where each test has SQLite in memory, and runs them there, once for each address given. The
account needs every right on databases named `artery_scratch_%`. The tests that race there
are in race_tests.blood and use the database of the address itself, whose payments tables
they drop. Nothing in the workspace changes.
"""
import json, os, pathlib, shutil, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
given = [name for name in ["ARTERY_MYSQL_URL_PAYMENTS", "ARTERY_MARIADB_URL_PAYMENTS"] if os.environ.get(name)]
if not given:
    sys.exit("set ARTERY_MYSQL_URL_PAYMENTS or ARTERY_MARIADB_URL_PAYMENTS: nothing is tried without an address")
copy = root / ".tmp" / "payments-on-mysql"
copy.mkdir(parents=True, exist_ok=True)
for name in ["workspace.blood", "package.lock"]:
    shutil.copy(root / name, copy / name)
for name in ["packages", "examples"]:
    shutil.rmtree(copy / name, ignore_errors=True)
    shutil.copytree(root / name, copy / name, ignore=shutil.ignore_patterns(".blood", "node_modules"))
package = copy / "packages" / "artery-payments-sql"
# Stands where `sql.sqlite.Memory` stands. The address is written into the copy: a test that
# chooses its database has no environment to read it from.
TESTDB = """namespace artery.payments.sql

fn scratch() -> artery.mysql.Config {
    let parsed: Option<artery.mysql.Config> = try artery.mysql.Config.from_url(%s)
    assert parsed.is_some()
    parsed ?? artery.mysql.Config { host: "", user: "" }
}
"""
# The services of the machine the driver uses, then the database. The tests keep their own
# clock, so a deadline never passes there: the server's lock timeout does.
server = ("std.sys.Clock.Fixed, std.sys.SystemEnv, std.sys.Net.Live, std.sys.Dns.Live, std.sys.Poll.Live, "
          "std.sys.Random.Live, std.sys.TlsRoots.Live, artery.mysql.Scratch(scratch())")
for test in package.glob("*_tests.blood"):
    source = test.read_text()
    test.write_text(source.replace("std.sys.Clock.Fixed, sql.sqlite.Memory", server))
subprocess.run(["blood", "pkg", "lock"], cwd=copy, check=True, stdout=subprocess.DEVNULL)
failed = 0
for name in given:
    print(f"--- {name}", flush=True)
    (package / "testdb_tests.blood").write_text(TESTDB % json.dumps(os.environ[name]))
    # A cached verdict would be that of another server.
    env = dict(os.environ, BLOOD_NO_VERDICT_CACHE="1")
    if subprocess.run(["blood", "test", "packages/artery-payments-sql", *sys.argv[1:]], cwd=copy, env=env).returncode:
        failed = 1
# It holds the password of the last server.
(package / "testdb_tests.blood").unlink(missing_ok=True)
sys.exit(failed)
