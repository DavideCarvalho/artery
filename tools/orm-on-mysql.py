#!/usr/bin/env python3
"""Run the whole test suite of artery.orm on MySQL or MariaDB.

    ARTERY_ORM_DB='mysql://user:password@127.0.0.1:PORT/database?ssl-mode=disabled' \
        python3 tools/orm-on-mysql.py [words for `blood test`]

It copies the workspace into .tmp/orm-on-mysql, puts a MySQL database where the tests have
SQLite in memory, and runs them there. Nothing in the workspace changes.
"""
import os, pathlib, re, shutil, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
if not os.environ.get("ARTERY_ORM_DB"):
    sys.exit("set ARTERY_ORM_DB to the server to test on: nothing is tried without an address")
copy = root / ".tmp" / "orm-on-mysql"
copy.mkdir(parents=True, exist_ok=True)
for name in ["workspace.blood", "package.lock"]:
    shutil.copy(root / name, copy / name)
for name in ["packages", "examples"]:
    shutil.rmtree(copy / name, ignore_errors=True)
    shutil.copytree(root / name, copy / name, ignore=shutil.ignore_patterns(".blood", "node_modules"))
orm = copy / "packages" / "artery-orm"
for extra in (root / "tools" / "orm-on-mysql").glob("*_tests.blood"):
    shutil.copy(extra, orm / extra.name)
for test in orm.glob("*_tests.blood"):
    if test.name != "testdb_tests.blood":
        source = test.read_text()
        # The services of the machine the driver uses, then the database. The tests keep
        # their own clock, so a deadline never passes there: the server's lock timeout does.
        machine = ("std.sys.SystemEnv, std.sys.Net.Live, std.sys.Dns.Live, std.sys.Poll.Live, "
                   "std.sys.Random.Live, std.sys.TlsRoots.Live, ScratchMysql()")
        source = re.sub(r"(std\.sys\.Clock\.(?:Fixed|Test)), sql\.sqlite\.Memory",
                        lambda m: m.group(1) + ", " + machine, source)
        source = source.replace("provide { sql.sqlite.Memory", "provide { std.sys.Clock.Live, " + machine)
        test.write_text(source)
package = orm / "package.blood"
text = package.read_text().replace(
    "test_deps: [", 'test_deps: [\n        Dep { name: "artery.mysql", caps: [.Clock, .Fs, .Net, .Random] }')
package.write_text(text)
subprocess.run(["blood", "pkg", "lock"], cwd=copy, check=True, stdout=subprocess.DEVNULL)
sys.exit(subprocess.run(["blood", "test", "packages/artery-orm", *sys.argv[1:]], cwd=copy).returncode)
