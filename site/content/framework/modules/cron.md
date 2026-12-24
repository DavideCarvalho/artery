Five-field cron expressions in a time zone, and the next time one comes. No clock, no files and
no capability: you give the time.

Most programs do not call it. They write `artery.queue.cron(..)`
([queue](../artery-queue-sql/README.md#periodic-jobs)) or a schedule of a durable workflow
([durable](../artery-durable-sql/README.md#schedules)).

```blood
fn next_report(now_ms: i64) -> Option<i64> fails { artery.cron.Bad } {
    let schedule = artery.cron.parse("0 8 * * mon-fri")?
    let zone = artery.cron.zone("America/Sao_Paulo")?
    artery.cron.next_after(schedule, zone, now_ms)
}
```

## Expressions

`minute hour day month weekday`. There is no field for seconds.

| Field | Values |
| --- | --- |
| minute | 0-59 |
| hour | 0-23 |
| day of the month | 1-31 |
| month | 1-12, `jan`-`dec` |
| day of the week | 0-7, `sun`-`sat`; 0 and 7 are Sunday |

Each is `*`, a value, a range `a-b` or a list with commas; `*`, a range or a value may have a
step (`*/15`, `10-40/10`, `5/20`). Or one of `@hourly`, `@daily`, `@weekly`, `@monthly`,
`@yearly`.

**When both day fields are restricted, either one matches**, as in cron: `0 0 13 * fri` is every
13th and every Friday. A day field that starts with `*` (also `*/2`) is not restricted, and then
both must match: `0 0 */2 * fri` is the Fridays with an odd date.

`parse` fails with `Bad { message }`, which names the field and the value. An expression that
never happens, such as `0 0 31 2 *`, is refused too.

## When the clocks move

- A schedule whose **hour field allows every hour** (`*/15 * * * *`, `30 * * * *`, `@hourly`)
  counts real time. It runs at each matching minute that happens: both times round when an hour
  repeats, and nothing extra for minutes that are skipped.
- **Any other** names times of day. A time that happens twice runs once, the first time. A time
  that does not exist that day runs at the first moment after the gap, once however many were
  skipped.

`0 */2 * * *` does not allow every hour, so it follows the second rule.

## Time zones

Names as in `America/Sao_Paulo`, `Europe/Lisbon` or `UTC`, aliases included. The table is in the
source ([`zones.blood`](zones.blood), tzdata `TZDATA_VERSION`): each name with the rule it
follows **today**. An unknown name is refused, with the closest one.

**It is today's rule, applied to every time. There is no history.** What is therefore wrong:

- A country that changes its law keeps the old rule until you use a version of Artery with a
  newer table. A rule that changes at another date than the law announced is not seen at all.
- A year or a season the data lists as different. With tzdata 2026f: `America/Havana` is one hour
  off from now to 14 March 2027 (the data keeps Cuba on summer time through that winter, the
  rule does not), and `Asia/Gaza` and `Asia/Hebron` differ in some later years, around Ramadan.
- Past times. Do not use this to convert old dates.

Morocco, which used to move its clocks around Ramadan, is on `+00` all year in 2026f, so its
rule is right from September 2026 on.

## Public API

| Name | What it is |
| --- | --- |
| `parse(expression) -> Schedule fails { Bad }` | |
| `zone(name) -> Zone fails { Bad }`, `utc() -> Zone` | |
| `next_after(schedule, zone, after_ms) -> Option<i64>` | The first time strictly after, a whole minute, in epoch milliseconds. `.None` outside the years 1 to 9999 |
| `offset_ms(zone, at_ms) -> i64` | Local time minus UTC |
| `fingerprint(schedule, zone) -> u64` | Changes when the times do, and only then |
| `Bad { message }`, `TZDATA_VERSION` | |

## Tests

```sh
blood test packages/artery-cron
python3 -I tools/cron-compare.py   # against Python's zoneinfo, walking every minute
python3 -I tools/cron-zones.py     # makes zones.blood again from the system's tzdata
```

`cron-compare.py` found no difference over 28 zones, 22 expressions and the days around every
change of the clocks in 2027, 2028, 2031 and 2037, apart from the stretches above, where it
compares with the rule alone.

## Module layout

Package `artery-cron` (implementation in `calendar.blood`, `cron.blood`, `zone.blood`, `zones.blood`; tests in `cron_tests.blood`).
