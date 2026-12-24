#!/usr/bin/env python3
"""Writes packages/artery-cron/zones.blood: every zone and alias of the system's tzdata with the
POSIX rule it follows today (the last line of its file).

    python3 tools/cron-zones.py [/usr/share/zoneinfo]

tzdata.zi names the zones and the aliases; the rule of an alias is its target's, so an alias
whose file the system leaves out (US/Eastern, without `tzdata-legacy`) is still known.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "packages" / "artery-cron" / "zones.blood"


def rule_of(folder, name):
    data = (folder / name).read_bytes()
    if data[:4] != b"TZif" or data[4:5] == b"\0":
        raise SystemExit(f"{name}: not a TZif file of version 2 or later")
    return data.rstrip(b"\n").rsplit(b"\n", 1)[-1].decode("ascii")


def main():
    folder = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/zoneinfo")
    version = "unknown"
    zones, links = [], {}
    for line in (folder / "tzdata.zi").read_text().splitlines():
        words = line.split()
        if line.startswith("# version "):
            version = words[2]
        elif words and words[0] == "Z":
            zones.append(words[1])
        elif words and words[0] == "L":
            links[words[2]] = words[1]
    zones = [z for z in zones if z != "Factory"]
    target = {z: z for z in zones}
    for alias, to in links.items():
        seen = set()
        while to in links and to not in seen:
            seen.add(to)
            to = links[to]
        if to != "Factory":
            target[alias] = to
    by_rule = {}
    for name, to in target.items():
        by_rule.setdefault(rule_of(folder, to), []).append(name)
    rows = []
    for rule in sorted(by_rule):
        rows.append(f'    "{rule} {" ".join(sorted(by_rule[rule]))} "')
    text = (
        "namespace artery.cron\n\n"
        "// Written by tools/cron-zones.py from the system's tzdata. Do not edit.\n"
        "// Each line: the POSIX rule, then every name that follows it, a space after each.\n\n"
        "/// The tzdata release the table of zones was made from.\n"
        f'pub const TZDATA_VERSION: str = "{version}"\n\n'
        f"priv const ZONES: [str; {len(rows)}] = [\n" + ",\n".join(rows) + "\n]\n"
    )
    OUT.write_text(text)
    print(f"{OUT}: {len(target)} names, {len(rows)} rules, tzdata {version}")


if __name__ == "__main__":
    main()
