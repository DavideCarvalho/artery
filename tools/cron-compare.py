#!/usr/bin/env python3
"""Compares artery.cron with Python's zoneinfo, by walking every minute.

    python3 -I tools/cron-compare.py [work folder, default .tmp/cron-compare]

Builds a small program around packages/artery-cron (`blood` on PATH), asks it for the times of
many expressions in many zones around the changes of the clocks, and walks the same stretches
minute by minute with zoneinfo. Also compares the offset of every name of the table.

The walk follows the system's data, which may list changes that the rule of today does not give
(a year that is different, months of Ramadan). Those stretches are counted apart, printed, and
compared against zoneinfo reading the rule alone.
"""
import datetime as dt
import io
import pathlib
import random
import re
import shutil
import struct
import subprocess
import sys
import zoneinfo

ROOT = pathlib.Path(__file__).resolve().parent.parent
UTC = dt.timezone.utc
YEARS = (2027, 2028, 2031, 2037)

PROGRAM = r'''namespace cmp

fn answer(line: str) -> str {
    let parts = line.split(";")
    let out: str = ""
    let got: Result<(), artery.cron.Bad> = try {
        let zone = artery.cron.zone(parts[0])?
        if parts[1] == "offsets" {
            for at in parts[2].split(",") {
                out.push("${artery.cron.offset_ms(zone, number(at))},")
            }
        } else {
            let schedule = artery.cron.parse(parts[1])?
            let after = number(parts[2])
            let until = number(parts[3])
            loop {
                let .Some(next) = artery.cron.next_after(schedule, zone, after) else { break }
                if until != 0 && next > until { break }
                out.push("$next,")
                // A time that is not later would be asked for again for ever: it shows as a difference.
                if next <= after { break }
                if until == 0 { break }
                after = next
            }
        }
    }
    match got {
        .Ok(_) => out
        .Err(bad) => "error: $bad"
    }
}

fn number(text: str) -> i64 {
    std.num.parse_i64(text) ?? 0
}

pub fn main() -> u8 fails { std.sys.IoError, std.Malformed } {
    provide { std.sys.Host } {
        let all = std.bytes.Bytes.new()
        while std.sys.Stdio.read_in(mut all)? > 0 {}
        let text = all.to_str()?
        let out = std.bytes.Bytes.new()
        for line in text.split("\n") {
            if line.is_empty() { continue }
            out.push_str(answer(line.clone()))
            out.push_str("\n")
        }
        std.sys.Stdio.write_out(out.view_of())?
    }
    0
}
'''


def build(work):
    shutil.rmtree(work, ignore_errors=True)
    (work / "packages" / "cmp").mkdir(parents=True)
    shutil.copytree(ROOT / "packages" / "artery-cron", work / "packages" / "artery-cron")
    (work / "workspace.blood").write_text('Workspace {\n    members: ["packages/*"]\n}\n')
    (work / "packages" / "cmp" / "package.blood").write_text(
        'Package {\n    name: "cmp"\n    entry: "cmp.main"\n    deps: [Dep { name: "artery.cron" }]\n}\n')
    (work / "packages" / "cmp" / "cmp.blood").write_text(PROGRAM)
    subprocess.run(["blood", "build", "packages/cmp", "-o", "cmp-bin"], cwd=work, check=True)
    return work / "cmp-bin"


def ask(program, lines):
    out = subprocess.run([str(program)], input="\n".join(lines) + "\n", capture_output=True, text=True, check=True)
    answers = out.stdout.split("\n")[: len(lines)]
    assert len(answers) == len(lines), "the program answered fewer lines"
    return answers


def times(answer):
    assert not answer.startswith("error"), answer
    return [int(x) for x in answer.split(",") if x]


# The reference: an expression as sets, and a walk.

NAMES = {
    3: "jan feb mar apr may jun jul aug sep oct nov dec".split(),
    4: "sun mon tue wed thu fri sat".split(),
}
LIMITS = ((0, 59), (0, 23), (1, 31), (1, 12), (0, 7))


def read_field(index, text):
    low, high = LIMITS[index]

    def value(word):
        if word.isdigit():
            return int(word)
        return NAMES[index].index(word) + low

    found = set()
    for item in text.split(","):
        base, _, step = item.partition("/")
        if base == "*":
            a, b = low, high
        elif "-" in base:
            a, b = map(value, base.split("-"))
        else:
            a = value(base)
            b = high if step else a
        found.update(range(a, b + 1, int(step or 1)))
    if index == 4 and 7 in found:
        found = (found - {7}) | {0}
    return found


def read(expression):
    words = expression.split()
    sets = [read_field(i, w) for i, w in enumerate(words)]
    return sets, words[2].startswith("*") or words[4].startswith("*")


def matches(parsed, wall):
    (minutes, hours, days, months, weekdays), both = parsed
    if wall.minute not in minutes or wall.hour not in hours or wall.month not in months:
        return False
    day = wall.day in days
    weekday = wall.isoweekday() % 7 in weekdays
    return (day and weekday) if both else (day or weekday)


def walk(zone, begin, end):
    """For each UTC minute of [begin, end): its wall time, whether that wall time was seen
    before, and the wall times the clocks have just skipped."""
    minute = dt.timedelta(minutes=1)
    rows, seen, before = [], set(), None
    at = begin - dt.timedelta(days=2)
    while at < end:
        wall = at.astimezone(zone).replace(tzinfo=None, fold=0)
        skipped = []
        if before is not None and wall > before + minute:
            gap = before + minute
            while gap < wall:
                skipped.append(gap)
                gap += minute
        if at >= begin:
            rows.append((int(at.timestamp()) * 1000, wall, wall in seen, skipped))
        seen.add(wall)
        before = wall
        at += minute
    return rows


def expected(rows, parsed):
    real = len(parsed[0][1]) == 24
    out = []
    for at, wall, again, skipped in rows:
        if real:
            fires = matches(parsed, wall)
        else:
            fires = (not again and matches(parsed, wall)) or any(matches(parsed, w) for w in skipped)
        if fires:
            out.append(at)
    return out


def rule_of(name):
    data = pathlib.Path("/usr/share/zoneinfo", name).read_bytes()
    return data.rstrip(b"\n").rsplit(b"\n", 1)[-1].decode()


def rule_zone(rule):
    """zoneinfo reading the rule and nothing else."""
    block = b"TZif2" + bytes(15) + struct.pack(">6I", 0, 0, 0, 0, 1, 4) + struct.pack(">lBB", 0, 0, 0) + b"UTC\0"
    return zoneinfo.ZoneInfo.from_file(io.BytesIO(block + block + b"\n" + rule.encode() + b"\n"), key=rule)


def changes(zone, year):
    at = dt.datetime(year, 1, 1, tzinfo=UTC)
    end = dt.datetime(year + 1, 1, 1, tzinfo=UTC)
    last = at.astimezone(zone).utcoffset()
    found = []
    while at < end:
        at += dt.timedelta(hours=6)
        now = at.astimezone(zone).utcoffset()
        if now != last:
            found.append(at - dt.timedelta(hours=3))
            last = now
    return found


EXPRESSIONS = [
    "* * * * *", "*/15 * * * *", "0 * * * *", "30 * * * *", "7 0-23 * * *", "*/13 */1 * * *",
    "0 */2 * * *", "30 2 * * *", "0 2 * * *", "0 3 * * *", "30 1 * * *", "0 0 * * *",
    "45 23 * * *", "*/20 1-3 * * *", "* 2 * * *", "0,30 0,1,2,3 * * *", "15 22-23,0-4 * * *",
    "0 3 * * sun", "30 0 1-7 * mon", "0 0 */2 * sat", "0 4 1,15 * fri", "59 23 31 12 *",
]

# Zones with a rule of their own kind, and some whose clocks do not move.
ZONES = [
    "UTC", "America/Sao_Paulo", "Asia/Kathmandu", "America/New_York", "Europe/London",
    "Europe/Berlin", "Europe/Dublin", "Europe/Athens", "Asia/Beirut", "Africa/Cairo",
    "Asia/Jerusalem", "Asia/Gaza", "America/Havana", "America/Santiago", "Pacific/Easter",
    "America/Nuuk", "Atlantic/Azores", "America/St_Johns", "Australia/Adelaide",
    "Australia/Sydney", "Australia/Lord_Howe", "Pacific/Chatham", "Pacific/Auckland",
    "Pacific/Norfolk", "Antarctica/Troll", "America/Miquelon", "America/Adak", "Africa/Casablanca",
]


def main():
    work = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / ".tmp" / "cron-compare").resolve()
    program = build(work)
    random.seed(1)
    parsed = {e: read(e) for e in EXPRESSIONS}
    lines, wanted = [], []
    apart, stretches = [], 0

    for name in ZONES:
        system = zoneinfo.ZoneInfo(name)
        alone = rule_zone(rule_of(name))
        for year in YEARS:
            centres = changes(alone, year) or [dt.datetime(year, 6, 1, tzinfo=UTC)]
            # A turn of a year, and a leap day or the lack of one.
            centres += [dt.datetime(year + 1, 1, 1, tzinfo=UTC), dt.datetime(year, 3, 1, tzinfo=UTC)]
            for centre in centres:
                centre = centre.replace(minute=0)
                begin, end = centre - dt.timedelta(days=2), centre + dt.timedelta(days=2)
                rows = walk(alone, begin, end)
                real_rows = walk(system, begin, end)
                stretches += 1
                if [r[1] for r in rows] != [r[1] for r in real_rows]:
                    apart.append((name, begin.date(), end.date()))
                first, last = rows[0][0] - 1, rows[-1][0]
                for expression in EXPRESSIONS:
                    want = expected(rows, parsed[expression])
                    lines.append(f"{name};{expression};{first};{last}")
                    wanted.append(want)
                    # From any moment, also in the middle of a repeated hour.
                    near = int(centre.timestamp()) * 1000
                    for after in [near + random.randrange(-7_200_000, 7_200_000) for _ in range(6)]:
                        later = [t for t in want if t > after]
                        if later:
                            lines.append(f"{name};{expression};{after};0")
                            wanted.append(later[:1])

    print(f"asking for {len(lines)} answers", flush=True)
    wrong, total = 0, 0
    for line, want, got in zip(lines, wanted, ask(program, lines)):
        got = times(got)
        total += len(want)
        if got != want:
            wrong += 1
            if wrong <= 10:
                print("DIFFERENT", line, "want", want[:5], len(want), "got", got[:5], len(got))
    print(f"walk: {len(ZONES)} zones, {stretches} stretches of 4 days, {len(EXPRESSIONS)} expressions,"
          f" {len(lines)} answers, {total} times, {wrong} different")

    # Far apart times: a walk over whole days of many years, at UTC noon of the matching day.
    far = []
    for expression in ("0 12 29 2 *", "0 12 31 * *", "0 12 13 * fri", "0 12 29 2 */7", "0 12 1 1 mon"):
        rules = parsed[expression] if expression in parsed else read(expression)
        day = dt.datetime(2027, 1, 1, 12)
        found = []
        while day.year < 2200:
            if matches(rules, day):
                found.append(int(day.replace(tzinfo=UTC).timestamp()) * 1000)
            day += dt.timedelta(days=1)
        far.append((expression, found))
    answers = ask(program, [f"UTC;{e};{f[0] - 1};{f[-1]}" for e, f in far])
    far_wrong = sum(times(got) != want for (_, want), got in zip(far, answers))
    print(f"far apart: {len(far)} expressions, 2027-2199, {sum(len(f) for _, f in far)} times, {far_wrong} different")

    # The offset of every name, every 3 hours of two years.
    moments = []
    at = dt.datetime(2027, 1, 1, tzinfo=UTC)
    while at.year < 2029:
        moments.append(at)
        at += dt.timedelta(hours=3, minutes=15)
    table = (ROOT / "packages" / "artery-cron" / "zones.blood").read_text()
    names = [n for row in re.findall(r'^    "(.*) ",?$', table, re.M) for n in row.split(" ")[1:]]
    listed = ",".join(str(int(m.timestamp()) * 1000) for m in moments)
    answers = ask(program, [f"{n};offsets;{listed}" for n in names])
    cache, off_rule, off_system, absent = {}, [], {}, []
    links = {}
    for line in pathlib.Path("/usr/share/zoneinfo/tzdata.zi").read_text().splitlines():
        words = line.split()
        if words and words[0] == "L":
            links[words[2]] = words[1]
    for name, answer in zip(names, answers):
        got = [int(x) // 1000 for x in answer.split(",") if x]
        target = name
        while target in links:
            target = links[target]
        for source, zone in (("rule", rule_zone(rule_of(target))), ("system", zoneinfo.ZoneInfo(target))):
            key = (source, target)
            if key not in cache:
                cache[key] = [int(m.astimezone(zone).utcoffset().total_seconds()) for m in moments]
            if got != cache[key]:
                if source == "rule":
                    off_rule.append(name)
                else:
                    off_system[target] = sum(a != b for a, b in zip(got, cache[key]))
        if not pathlib.Path("/usr/share/zoneinfo", name).exists():
            absent.append(name)
    print(f"offsets: {len(names)} names, {len(moments)} moments of 2027-2028 each,"
          f" {len(off_rule)} differ from the rule read by zoneinfo {off_rule[:5]}")
    print(f"names with no file here, checked through their target: {len(absent)}")
    print(f"where the system's data is not today's rule (moments of {len(moments)}): {off_system}")
    print(f"stretches of the walk where it is not: {len(apart)}")
    for one in apart:
        print("   ", one[0], one[1], one[2])
    sys.exit(1 if wrong or far_wrong or off_rule else 0)


if __name__ == "__main__":
    main()
