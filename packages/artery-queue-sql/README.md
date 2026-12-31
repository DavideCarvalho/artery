# artery.queue.sql

Keeps the jobs of [`artery.queue`](../artery-queue/README.md) in SQLite, PostgreSQL, MySQL or MariaDB and runs
them, on threads of your program or in a process of their own.

**A job runs at least once, not exactly once.** A process that dies, or cannot reach the database,
after a handler did its work and before that was written, runs the job again. Give effects outside
the database a key of their own.

## Install

It is not part of the `artery` package. For the program below:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.queue", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-queue" } }
        Dep { name: "artery.queue.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-queue-sql" }, caps: [.Clock, .Process, .Scheduler] }
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.queue.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

Then `blood pkg lock`. For PostgreSQL use `sql.pg` in place of `sql.sqlite`, with its grants.

## A whole program

```blood
namespace app

/// A job: its data, and the name it is stored under.
@derive(std.Json)
struct Welcome {
    email: str
}

impl artery.queue.Job for Welcome {
    fn name() -> str { "welcome" }
}

/// The work. When it fails the job is tried again, later each time.
fn send_welcome(job: Welcome) -> () needs { http.Client } fails { artery.queue.Failed } {
    let request = http.ClientRequest.post("https://mail.example.com/send").with_json(job.email)
    let response = artery.queue.check(try http.Client.execute(request))?
    if !response.is_ok() {
        fail artery.queue.Failed { message: "the mail provider answered ${response.status}" }
    }
}

/// One line for each kind of job.
fn handle(mut claim: artery.queue.Claim) needs { http.Client } {
    claim.on({ job => try send_welcome(job) })
}

/// One thread of the workers, with a connection of its own.
fn attend(seat: artery.queue.sql.Seat) needs { http.Client, std.sys.Fs, std.sys.Clock, std.sys.Random, std.sys.Stdio } {
    provide { artery.diagnostics.Events.Silent } {
        // A database that does not open leaves the function, which `run` then calls again.
        let _: Option<()> = try {
            provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions { trusted: true }) } {
                seat.work({ mut claim => handle(mut claim) })
            }
        }
    }
}

/// Make the tables and push one job.
fn prepare() -> () needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } fails { sql.Error } {
    let _ = sql.migrate(artery.queue.sql.migrations(1, sql.Db.dialect()))?
    let _ = artery.queue.sql.push(Welcome { email: "ana@example.com" })?
}

pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks, http.DnsLookup, http.Client.Live } {
        try {
            provide { artery.diagnostics.Events.Silent } {
                provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) } { prepare()? }
            }
            // Until Ctrl+C or SIGTERM.
            artery.queue.sql.run(artery.queue.sql.Config { threads: 4 }, { seat => attend(seat) })?
            0
        } catch {
            _ => 1
        }
    }
}
```

`attend` has to be a named function, since layers cannot be provided in a closure that runs in a
thread. It runs once on each of `threads` threads and once more on the **keeper**, which only
renews leases and pushes periodic jobs; so open at least `threads + 1` connections' worth of
database. `seat.work` returns when the workers stop.

## Pushing, with your transaction

```blood
/// The user and their e-mail, or neither: the job is part of the transaction.
fn sign_up(email: str) -> () needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } fails { sql.Error } {
    provide { artery.orm.Atomic() } {
        let _ = sql"INSERT INTO users (email) VALUES ($email)".exec()?
        let _ = artery.queue.sql.push(Welcome { email: email.clone() })?
    }
}
```

`push` is one `INSERT` on the `sql.Db` of the place that calls it. In a transaction that rolls
back there is no job; a worker sees it only after the commit. It works from a controller.

Two ways to lose this, both of which push **outside** the transaction:

- Calling `push` from a layer of yours that was provided outside the transaction. A layer keeps
  the connection it was made with. On PostgreSQL such a job stays after the rollback.
- Using `sql.tx` without binding its connection (`sql.InTx`). `artery.orm.Atomic` binds it.

| | |
| --- | --- |
| `push(job)` | Due at once |
| `push_in(delay_ms, job)` | Due later |
| `push_at(at_ms, job)` | Due at a time, in epoch milliseconds |
| `push_with(job, artery.queue.Options { .. })` | Queue, priority, unique key, tries, delay |

Each answers the job's id. With a `unique` key that a waiting or running job holds, `push_with`
answers `.None` and adds nothing, also inside your transaction. So a push made while such a job is
running is dropped, even if the job read its data before your change. A job that finished or failed
holds no key.

## With the server, in one process

`run_beside` runs something else on a thread of its own and tells it when to stop. With
`artery` and `artery.server`, using `Welcome`, `handle` and `attend` as above:

```blood
layer Api: artery.server.Site needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    // Your controller routes, as in the README of artery.server.
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        provide { SignupsLive } {
            routes.dispatch_with(request) { ctx => Signups.handle(ctx) ?? artery.not_found() }.response.clone()
        }
    }
}

/// One thread of the server.
fn answer_on(seat: artery.server.Seat) needs { std.sys.Fs, std.sys.Clock, std.sys.Stdio } {
    provide { artery.diagnostics.Events.Silent } {
        let attempts: u64 = 0
        while attempts < 50 {
            let opened: Option<()> = try {
                provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions { trusted: true }) } {
                    provide { Api } { seat.attend() }
                }
            }
            if opened.is_some() { return }
            attempts += 1
            std.sys.Clock.sleep(std.time.millis(100))
        }
    }
}

/// The server, until `over`.
fn serve(over: std.sync.Atomic<bool>)
    needs { std.sys.Fs, std.sys.Clock, std.sys.Stdio, std.sys.Net, std.sys.Poll, std.tasks.Tasks } {
    try {
        artery.server.serve_many_until(
            3333, artery.server.Options {}, artery.server.Crew { threads: 4 },
            { port => std.sys.Stdio.eprintln("listening on $port") },
            { seat => answer_on(seat) }, { => over.load(.Acquire) },
        )?
    } catch {
        _ => std.sys.Stdio.eprintln("the server could not start")
    }
}
```

and in `main`, after making the tables:

```blood
let config = artery.queue.sql.Config { threads: 2 }
artery.queue.sql.run_beside(move config, { seat => attend(seat) }, { over => serve(over) })?
```

Use `run_beside`, not a `fork` of your own: it takes the signals before any thread starts.
`run` in its own `main` is the worker process of a program whose API is another.

## Failures and retries

A failed job waits `backoff_ms` (5 s), then twice as long each time, up to `max_backoff_ms`
(1 h). After `tries` failures (5) it goes to the failed list and stays there:

```blood
for job in artery.queue.sql.failed(50, .None)? {
    let _ = artery.queue.sql.retry(job.id)?
}
```

| | |
| --- | --- |
| `failed(limit, before)` | `Vec<FailedJob>`, newest first; `before` is the last id of the page seen |
| `retry(id)`, `retry_all()` | Back to waiting, due now, with all tries and no unique key |
| `delete(id)` | Remove a failed job. Waiting and running jobs cannot be removed |
| `counts()` | `Counts { waiting, running, failed }` |
| `forget_failed(name, older_than_ms)` | Remove old failed jobs of one name, when their data should not be kept |
| `board(action)` | For the Jobs tab of `artery.telescope.ui.watch_jobs`; `.None` when the database does not answer |

A successful job is removed: there is no history of done jobs.

## A worker that dies

A job is held for `lease_ms` (30 s), and the keeper renews it every quarter of that, so a job may
run much longer than its lease. When the process dies, the lease ends and another worker takes the
job. This does not count as one of its tries. A job taken `max_stalls` times (5) in a row with no
result, as one that crashes its process, goes to the failed list without running again.

A lease is not a lock on the world. The job **can run twice at the same time** when its holder is
alive and cannot renew for longer than the lease: the database is unreachable, one of your
transactions holds SQLite's write lock for that long, or the machine is frozen. Only the newest
holder can then write the result, and the old one publishes `lease_lost`.

A handler that traps (an index out of bounds, a failed `assert`) ends the whole process, the
server too under `run_beside`.

A handler that never returns keeps its thread, and its lease is renewed for as long as the process
lives. Give outgoing calls a time limit.

## Stopping

On Ctrl+C or SIGTERM each thread finishes the job it is in and takes no other; then `run` returns.
A second signal ends the process at once, and the jobs in progress are taken again after their
leases. Give your supervisor a grace period longer than your longest job.

`run_until(config, work, stop)` stops on your own condition instead. `stop` runs on a thread of
its own.

## Periodic jobs

```blood
let config = artery.queue.sql.Config {
    every: [
        artery.queue.every(3_600_000, Cleanup { days: 30 })
        artery.queue.cron("0 8 * * mon-fri", "America/Sao_Paulo", SendDigest {})
    ]
}
```

The keeper **pushes** the job once each time, among all processes on the database, and a worker
runs it like any other, with its retries.

For both kinds:

- While the job of an earlier time still waits or runs, a new time is skipped.
- Times that passed while nothing ran give one job, not one each.
- Two entries for one type of job need `.named("other")`. With a `cron` among them, the workers
  refuse to start without it.

`every(period_ms, job)` counts periods from 1970 in UTC, so hourly means on the hour, and pushes
at the first start.

`cron(expression, zone, job)` takes five fields and a time zone, as
[`artery.cron`](../artery-cron/README.md) reads them: see there for daylight saving and for what
the table of zones does not know.

- **A mistake is told at the start.** `run`, `run_beside` and `run_until` fail
  `RunError.Schedule { message }` before any thread starts, naming the job, the field and the
  value.
- **The first start pushes nothing**: it notes the next time. So does the first start after the
  expression or the zone changed (written another way with the same times, it is not a change).
  While old and new processes run side by side with different expressions, a time that falls in
  that overlap may be missed.
- Machines whose clocks differ by seconds do not push twice.
- A machine whose clock is badly wrong, by more than a day, notes a time far off. Each other
  worker corrects such a value once. While the wrong machine runs there may be extra jobs, and
  after it is gone the job can wait until a worker restarts.
- A clock moved back a little waits until it reaches the noted time.

The row of each entry is in `artery_periods`: the next time in `next_at`, and in `every_ms` the
period, or for a `cron` a negative number that stands for its times. An entry taken out of the
code leaves its row, which does nothing.

For work of several steps that must survive a crash, use the
[schedules of durable workflows](../artery-durable-sql/README.md#schedules).

## Settings

| `Config` | Default | |
| --- | --- | --- |
| `threads` | 1 | Jobs run at once in this process, up to 64 |
| `queues` | `[]`, all | Take from these only, **the first first**: a later queue waits while an earlier one has work |
| `name` | `worker` | Written on the jobs held, for whoever reads the table |
| `lease_ms` | 30 000 | See above |
| `poll_ms` | 500 | How long an idle thread waits. A new job waits up to this |
| `backoff_ms`, `max_backoff_ms` | 5 000, 3 600 000 | Between tries |
| `max_stalls` | 5 | See above |
| `every` | `[]` | Periodic jobs |
| `until_idle` | off | Return once nothing is due |

A process whose settings name queues only takes those. Make sure some process takes every queue
you push to. A worker must handle every job it can take: a kind it does not know fails, so during a
deploy that adds a kind, old workers may use up some of its tries.

## Several processes

Start as many as you like. Use PostgreSQL for several machines; there, workers skip the job
another is taking (`FOR UPDATE SKIP LOCKED`). On SQLite one writes at a time. Times come from the
clocks of the processes, so keep them in step.

**Make the tables before processes start in parallel**: two `sql.migrate` at once are not safe.
With tables of your own, append `migrations(first, dialect)` to your list; it takes
`MIGRATION_COUNT` versions.

When the database is away, workers wait up to 5 seconds between tries, and a finished job's result
is retried until it is written. A push fails with `sql.Error`, and so does your transaction.

## Events

`artery.diagnostics` events of `queue`: `pushed` (after the commit), `done`, `failed` (it will be
tried again), `dead` (to the failed list), `lease_lost`, `worker_error`. They carry the id, name,
queue and attempt, never the job's data or its error.

## Testing

```blood
provide { std.sys.Random.Fixed, std.sys.Clock.Test, artery.diagnostics.Events.Silent, sql.sqlite.Memory } {
    let _ = sql.migrate(artery.queue.sql.migrations(1, sql.Db.dialect()))?
    sign_up("ana@example.com")?
    let ran = artery.queue.sql.run_all_now({ mut claim => handle(mut claim) })?
    assert ran == artery.queue.sql.Ran { done: 1 }
}
```

`run_all_now` runs every waiting job on the calling thread, delayed ones too, a failing one again
until it is out of tries.

## Public API

`push`, `push_in`, `push_at`, `push_with`, `run`, `run_beside`, `run_until`, `run_all_now`,
`Config`, `Seat`, `Seat.work`, `Seat.number`, `RunError` (`Threads`, `Deserted`, `Schedule`), `Ran`,
`failed`, `FailedJob`, `retry`, `retry_all`, `delete`, `counts`, `Counts`, `migrations`,
`MIGRATION_COUNT`, `now_ms`, `forget_failed`, `board`.

`run` fails `Deserted` when the worker function returns on the keeper or on every other thread
without being asked, usually a database that cannot be opened. It first runs it again 50 times,
100 ms apart, while it has not reached `seat.work`.

Tables: `artery_jobs` and `artery_periods`.

## Tests

```sh
blood test packages/artery-queue-sql                      # SQLite
PG_URL=postgres://... blood test packages/artery-queue-sql   # and PostgreSQL; drops its tables
ARTERY_MYSQL_URL_QUEUE=mysql://... ARTERY_MARIADB_URL_QUEUE=mariadb://... blood test packages/artery-queue-sql
```

Also tried with real processes: 3 workers of 3 threads and a process pushing in transactions,
killed with `kill -9` (now and then SIGTERM) every 30 to 250 ms, on SQLite and PostgreSQL. No
committed job was lost, no job of a rolled back transaction ran, no job ran in two places at once,
and no period pushed twice. With the database cut for up to 2.5 s and a 1 s lease, jobs longer
than the lease did run twice at once, as said above.

On MySQL 8.4 and on MariaDB 11.4, for 60 s each: two processes pushing a job with a row of
their own in one transaction and three running them, one of the five killed with `kill -9`
every 50 to 300 ms, and the database server killed once and started again. Of over 16 000
jobs on each, none was lost or left behind; about 30 ran twice (delivery is at least once).

Repeated for 90 s each with the driver that sends a deadlocked statement again, among
processes also signing people up, notifying, using `artery.state` and saving chats: about
470 `kill -9` on each server and one of the database. Of some 60 000 jobs on each, none was
lost, none of a rolled back transaction ran, and 40 to 60 ran twice.

`cron` was tried with three worker processes on each of the four databases, their clocks running
30 times as fast and up to 9 seconds apart, one killed with `kill -9` every 0.4 to 2 seconds, all
of them down for a while, and a fourth with a clock a year ahead: no minute was pushed twice, the
time down gave one job, and nothing was lost.

On MySQL create the tables with `artery.orm.migrate`.

## Missing

Limits of jobs per kind or per second, batches and chains, a history of done
jobs, cancelling a waiting job, waking an idle worker when a job is pushed.
