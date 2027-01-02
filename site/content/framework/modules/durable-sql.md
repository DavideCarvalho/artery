## Install

It is not part of the `artery` package.

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.diagnostics"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" }
        }
        Dep {
            name: "artery.durable"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-durable" }
        }
        Dep {
            name: "artery.durable.sql"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-durable-sql" }
            caps: [.Clock]
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.durable.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
    ]
}
```

Then run `blood pkg lock`. For PostgreSQL, use `sql.pg` in place of `sql.sqlite`, with the grants
of Blood's `sql.pg`; for MySQL and MariaDB see [below](#mysql-and-mariadb). **Blood's cryptography and TLS are unaudited**: do not rely on them for a
connection that crosses a network you do not trust. To serve HTTP from the same program, add
`artery.server` as its README says.

## Usage

With `perform` as below:

```blood
provide { std.sys.Clock.Live, artery.diagnostics.Events.Silent } {
    provide { std.sys.Random.Fixed, sql.sqlite.Memory } {
        let _ = sql.migrate(artery.durable.sql.migrations(1, sql.Db.dialect()))?
        let _ = sql"CREATE TABLE charges (id TEXT PRIMARY KEY, order_id BIGINT NOT NULL)".exec()?
        let store = artery.durable.sql.SqlStore.new()
        let id = store.start_with_key<u64>("order", 7, artery.durable.sql.now_ms(), "order-7")?
        provide { artery.durable.sql.Stop.Manual } {
            let config = artery.durable.sql.Worker { name: "w1", until_idle: true }
            let _ = store.work(config, { claim => try perform(claim) })
            let _ = store.signal<str>(id, "approve", "ana", artery.durable.sql.now_ms())?
            let _ = store.work(config, { claim => try perform(claim) })
        }
    }
}
```

## MySQL and MariaDB

Tested on MySQL 8.4.10 and MariaDB 11.4.14, with [`artery.mysql`](../artery-mysql). Make the
tables with `artery.orm.migrate`: `sql.migrate` refuses MySQL. The `package.blood`:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep {
            name: "artery.diagnostics"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" }
        }
        Dep {
            name: "artery.durable"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-durable" }
        }
        Dep {
            name: "artery.durable.sql"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-durable-sql" }
            caps: [.Clock]
        }
        Dep {
            name: "artery.orm"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-orm" }
            caps: [.Clock]
        }
        Dep {
            name: "artery.mysql"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mysql" }
            caps: [.Clock, .Fs, .Net, .Random]
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
    ]
    grants: [
        Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

A whole program. Give it an empty database in `DATABASE_URL`, such as
`mysql://app:secret@127.0.0.1:3306/shop?ssl-mode=disabled` (or `mariadb://`):

```blood
namespace app

fn greet(mut ctx: artery.durable.WorkflowCtx, order: u64) -> str fails { artery.durable.WorkflowError } {
    ctx.step<str, artery.durable.WorkflowError>("hello", { => "order $order" })?
}

fn perform(claim: artery.durable.sql.Claim) -> artery.durable.RunResult
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { sql.Error, artery.durable.sql.StoreError, artery.durable.WorkflowError } {
    artery.durable.sql.SqlStore.new().work_claim<u64, str>(claim, { mut ctx, order => try greet(mut ctx, order) })?
}

fn start_and_work()
    needs { sql.Db, std.sys.Clock, std.sys.Stdio, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { sql.Error, artery.orm.MigrationRefused } {
    let tables = artery.durable.sql.migrations(1, sql.Db.dialect())
    let _ = artery.orm.migrate(artery.orm.with_library(tables, []))?
    let store = artery.durable.sql.SqlStore.new()
    let _ = store.start_with_key<u64>("greet", 7, artery.durable.sql.now_ms(), "order-7")?
    let config = artery.durable.sql.Worker { name: "w1", until_idle: true }
    let done = store.work(config, { claim => try perform(claim) })
    std.sys.Stdio.eprintln("executed ${done.executed}")
}

fn run(url: str)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots, std.sys.Stdio, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { sql.Error, artery.mysql.Error, artery.orm.MigrationRefused } {
    provide { artery.mysql.Open(artery.mysql.Config.from_url(url)?) } { start_and_work()? }
}

pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, artery.diagnostics.Events.Silent, artery.durable.sql.Stop.Manual } {
        let url = std.sys.Env.var("DATABASE_URL") ?? ""
        let ran: Option<()> = try run(url)
        if ran.is_some() { 0 } else { 1 }
    }
}
```

For processes that serve and work, open the database this way in the `main` of
[Roles](#roles). Threads can share one `artery.mysql.Pool` with `artery.mysql.Pooled(pool)`.
`ON CONFLICT` in your own SQL, as in `charge` below, is `INSERT IGNORE` or
`ON DUPLICATE KEY UPDATE` there.

**Lengths.** Three values are indexed, and MySQL indexes text of a length only:

| Value | Most characters | A longer one |
| --- | ---: | --- |
| workflow name | 191 | `start` fails `sql.Error.Constraint` |
| idempotency key | 512 | `start_with_key` fails `sql.Error.Constraint` |
| signal name | 191 | `signal` fails `WorkflowError.InvalidInput` |

`start` also publishes the event `value_too_long` with the field and the limit. A wait for a
longer signal name can never be signalled there. SQLite and PostgreSQL take any length. Inputs,
results, errors and step names are `LONGTEXT`; one statement holds at most `max_packet` of
`artery.mysql` (64 MB) and the server's `max_allowed_packet`. Text is compared byte by byte, as
on the others: `order-7`, `Order-7` and `order-7 ` are three keys.

**What differs.**

- A transaction of the store that MySQL ends to break a deadlock is run again, up to five times;
  no step executes again for it. **Inside a transaction of yours** it cannot be: it fails
  `sql.Error.Busy`, and yours is over.
- The store counts on `READ COMMITTED`, which `artery.mysql` sets.
- Claims use `FOR UPDATE SKIP LOCKED` and lock only the runs they take. With several workflow
  names, `claim_due_for` makes one more query for each.
- A migration stopped half way shows in `db:status`. The tables' migration finishes when run
  again after `db:forget`; the second migration is one statement, which happens or does not.

**Speed.** Runs of five trivial steps, one commit each, on one busy 8-CPU machine over TCP
without TLS, binary log off: the median of three. Read the differences roughly; single results
varied by half.

| | PostgreSQL 16 | MySQL 8.4 | MariaDB 11.4 |
| --- | ---: | ---: | ---: |
| claims a second, one at a time | 540 | 580 | 480 |
| claims a second, 50 at a time | 11,000 | 8,000 | 7,000 |
| steps a second, one worker | 490 | 290 | 300 |
| steps a second, four workers | 1,400 | 700 | 1,100 |

## A worker

```blood
fn charge(key: str, order: u64) -> i64 needs { sql.Db } fails { sql.Error } {
    sql"INSERT INTO charges (id, order_id) VALUES ($key, $order) ON CONFLICT (id) DO NOTHING".exec()?
}

/// The workflow: an ordinary function. Its steps use what it declares in `needs`.
fn fulfil(mut ctx: artery.durable.WorkflowCtx, order: u64) -> str
    needs { sql.Db } fails { artery.durable.WorkflowError } {
    // The same on every execution of this step, so a repeated one changes nothing.
    let key = ctx.step_key()
    let policy = artery.durable.StepPolicy.retrying(3, 1000)
    let _ = ctx.attempt<i64, sql.Error>("charge", policy, { => try charge(key, order) })?
    let approver = ctx.wait_for_signal<str>("approve")?
    ctx.step<str, artery.durable.WorkflowError>("ship", { => "order $order, approved by $approver" })?
}

/// What the worker does with one claim: choose by workflow and execute.
fn perform(claim: artery.durable.sql.Claim) -> artery.durable.RunResult
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { sql.Error, artery.durable.sql.StoreError, artery.durable.WorkflowError } {
    let store = artery.durable.sql.SqlStore.new()
    if claim.workflow == "order" {
        store.work_claim<u64, str>(claim, { mut ctx, order => try fulfil(mut ctx, order) })?
    } else {
        fail artery.durable.WorkflowError.NotFound { what: "workflow '${claim.workflow}'" }
    }
}

/// Returns only when the process is asked to stop.
fn work(name: str) -> ()
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events, artery.durable.sql.Stop } {
    let config = artery.durable.sql.Worker { name: name.clone(), workflows: ["order"] }
    let _ = artery.durable.sql.SqlStore.new().work(config, { claim => try perform(claim) })
}
```

`work` claims what is due, hands each claim to the closure, and waits `poll_ms` when there is
nothing. It returns only when `Stop` is requested (or, with `until_idle`, when nothing is due),
and answers counts of what it did.

The closure answers the result of `work_claim`, or `.None` when it failed. A failure of one run
does not stop the others. A run whose handler answered `.None` stays held until its lease ends,
and is then handed out again.

| `Worker` field | Default | |
| --- | --- | --- |
| `name` | required | Written on the runs it holds. Give each process its own |
| `workflows` | `[]`, all of this app | Claim only runs of these workflows. List exactly what the closure handles. [Those of other apps](#runs-of-other-apps) must be named |
| `limit` | 5 | Runs for each claim, executed one after another. The lease of each starts again when its turn comes |
| `lease_ms` | 30 000 | How long a run stays held without progress. It must exceed the longest step |
| `poll_ms` | 500 | Wait when nothing is due |
| `max_attempts` | 10 | Claims in a row that commit nothing before the run is given up |
| `jobs` | `[]` | `Job { name, every_ms }`, run by `work_with_jobs` |
| `until_idle` | off | Return when nothing is due, or when the database fails |

**Giving up.** A run that kills its worker, or whose handler never succeeds, commits nothing.
After `max_attempts` such claims in a row the worker marks it `failed`, with the error
`given up: 10 claims in a row committed nothing`, records a `RunFailed` event and does not hand
it out again. `resume` or `resume_with` tries it again. Any committed progress starts the count
again, so a long run with many waits is never given up for its age.

**A database that is away** does not end the loop: it waits, up to 5 seconds, and tries again.
Opening the database is outside the loop, in your `main`: see below.

Failures are published as `durable` events, `worker_error` and `run_given_up`.

### Stopping

`Stop.OnSignals` turns Ctrl+C and SIGTERM into a request. The worker then finishes the step it is
in, commits it, gives that run back, gives back the runs it had claimed and not begun, and
returns. Another worker can claim them at once, without waiting for a lease.

- This needs `work_claim`. A closure that uses `run_claimed_with` instead finishes the whole run,
  up to its next wait, before the worker stops.
- A step cannot be interrupted: stopping takes as long as the step does. Give your supervisor a
  grace period longer than your longest step. A killed process loses nothing, but its runs wait
  for their lease.
- A turn in which a step failed and the body caught it goes on to its end first.
- A run whose release fails, because the database is away, waits for its lease.

`Stop.Manual` watches no signal: only `Stop.request()` stops.

### Many runs at once

`work` executes one run after another. `work_many` does it on several threads, so a step that waits
for an API or a slow query holds up only its own run:

```blood
/// One thread: it has the database and works until the program is asked to stop.
fn attend(seat: artery.durable.sql.Seat, pool: sql.pg.Pool) -> artery.durable.sql.Worked
    needs { crypto.Crypto, tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots } {
    provide { sql.pg.Pooled(pool), artery.diagnostics.Events.Silent, artery.durable.sql.Stop.At(seat) } {
        seat.work(artery.durable.sql.SqlStore.new(), { claim => try perform(claim) })
    }
}

/// `pool` has a `max_size` of at least 8.
fn work_on_many(pool: sql.pg.Pool) -> artery.durable.sql.Worked
    needs { crypto.Crypto, tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots, std.tasks.Tasks, artery.durable.sql.Stop } {
    let config = artery.durable.sql.Worker { name: "w1", workflows: ["order"], limit: 1 }
    artery.durable.sql.work_many(8, config, { seat => attend(seat, pool) })
}
```

`main` provides `std.tasks.PoolTasks`, and `crypto.Unaudited` and `tls.Unaudited` once for all threads. Each thread is a worker of its own, `w1-1`, `w1-2` and so on.

- **One pool for all the threads.** Where the database is a layer around the call, as SQLite is,
  `attend` may ask for `sql.Db` in its `needs` in place of a pool.
- **SQLite has one writer**, so threads help there only while steps wait. Open the file once and
  share it: a file opened many times is read again after each write of another.
- While nothing is due the threads ask in turns, together as often as one worker.
- Jobs and schedules are looked after by the first thread. A stop lets each finish its step.
- With `limit: 1` no run waits behind another of the same thread.

### Starting many runs

Every start locks the counter of runs until it is committed, so starts of one database happen one
at a time. `start_all` starts any number together, all or none, and answers their ids in order:

```blood
let runs: Vec<artery.durable.sql.RunToStart> = []
for order in orders { runs.push(artery.durable.sql.RunToStart { workflow: "order", input_json: std.json.encode(order) }) }
let ids = store.start_all(runs, artery.durable.sql.now_ms())?
```

### Children and remote steps

A worker takes the children of a workflow as any run: name them in `handle`. A process that only
does one kind of work names only that in `Worker.workflows`:

```blood
/// The machine that renders.
fn attend(store: artery.durable.sql.SqlStore, claim: artery.durable.sql.Claim) -> Option<artery.durable.RunResult>
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events, artery.durable.sql.Stop } {
    try store.work_claim<artery.durable.RemoteInput, std.json.Value>(claim, { mut ctx, given =>
        try artery.durable.remote_step<Order, str, RenderError>(mut ctx, given, { order => try render(order) })
    })
}

let worker = artery.durable.sql.Worker { name: "render-1", workflows: [artery.durable.step_workflow("render_invoice")] }
```

- A child is created in the commit of its parent, up to thousands at once.
- When a run ends, who waits for it is told just after, in one more statement or short transaction.
  If the process dies in between, the ended run is handed out again 5 seconds later only for that.
- `cancel` and `cancel_undoing` go on to the children, one after another. If the process dies
  halfway, the ones left run to their end: cancel again.
- A child costs about half more than a run nobody waits for: with 0.31.0, one worker and
  PostgreSQL on localhost, 5 ms a run of three steps and 7.5 ms a child, from 100 to 4,000 children.

### A step that happens once

A step may happen again when its process dies before it is saved. When its effect is in the same database,
save both together:

```blood
fn debit(claim: artery.durable.sql.Claim, mark: artery.durable.StepMark, account: i64) -> i64
    needs { sql.Db, artery.diagnostics.Events } fails { sql.Error } {
    provide { artery.orm.Atomic() } {
        let _ = sql"UPDATE accounts SET cents = cents - 100 WHERE id = $account".exec()?
        let left = sql"SELECT cents FROM accounts WHERE id = $account".scalar<i64>()?
        artery.durable.sql.keep_step<i64>(claim, mark, left)?
        left
    }
}

// In the workflow, which is given its claim:
let mark = ctx.next_step("debit")
let left = ctx.attempt<i64, sql.Error>("debit", policy, { => try debit(claim, mark, account) })?
```

### Events that start runs

```blood
let worker = artery.durable.sql.Worker {
    name: "worker-1"
    triggers: [
        artery.durable.sql.on_event("payment.settled", "send_receipt").only("currency", "BRL")
        artery.durable.sql.on_event("page.viewed", "count_views").by<u64>("page", 0)
    ]
}
```

- The first starts a run for each event, with the payload as its input, in the commit that keeps the event.
- The second has one run for each `page`, which reads the events as letters: with `ctx.receive_many` it takes
  them some at a time.
- Triggers are kept in the database, so whoever publishes needs none. Taking one out of the code does not
  remove it: call `store.forget_trigger(event, workflow)`.

### Progress while it runs

What a workflow publishes with `ctx.set_event` is saved before its next step starts, and anyone
can read it: `store.get_event<u64>(id, "percent")?`. It is one query and takes no lock.

### Other periodic work

`work_with_jobs` runs `config.jobs` in the same loop, each at the start and then every
`every_ms`. Every worker runs its own, so a job must be safe to run in several processes at once,
as the two of `artery.payments.sql` are:

```blood
/// Finish the charges and refunds that a crash or a silent gateway left open.
fn settle() -> ()
    needs { sql.Db, std.sys.Clock, artery.payments.Gateway, artery.diagnostics.Events }
    fails { sql.Error, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    let store = artery.payments.sql.SqlStore.new()
    let now = artery.durable.sql.now_ms().to_u64()
    for a in store.open_attempts(now, 50)? {
        if !a.stale {
            let _ = store.settle(a.provider, a.kind, a.key, now)?
        }
    }
}

fn renew() -> ()
    needs { sql.Db, std.sys.Clock, artery.payments.Gateway, artery.diagnostics.Events }
    fails { sql.Error, artery.payments.sql.StoreError, artery.payments.PaymentError } {
    let now = artery.durable.sql.now_ms().to_u64()
    let _ = artery.payments.sql.SqlStore.new().renew_due("stripe", now, 50)?
}

/// `.None` when the job failed: the worker reports it and goes on.
fn run_job(name: str) -> Option<()>
    needs { sql.Db, std.sys.Clock, artery.payments.Gateway, artery.diagnostics.Events } {
    if name == "settle" { try settle() } else { try renew() }
}

fn work_and_bill(name: str) -> ()
    needs { sql.Db, std.sys.Clock, artery.payments.Gateway, artery.diagnostics.Events, artery.durable.sql.Stop } {
    let config = artery.durable.sql.Worker {
        name: name.clone()
        workflows: ["order"]
        jobs: [
            artery.durable.sql.Job { name: "settle", every_ms: 30_000 }
            artery.durable.sql.Job { name: "renew", every_ms: 3_600_000 }
        ]
    }
    let _ = artery.durable.sql.SqlStore.new().work_with_jobs(config, { claim => try perform(claim) }, { job => run_job(job) })
}
```

Jobs run between runs, on the same thread: a long step delays them, and a long job delays runs.

## Runs from anywhere

`artery.durable.start`, `signal`, `cancel`, `retry`, `find_run` and `list_runs` ask the service
`artery.durable.Runs`. `SqlRuns` answers it from this database, so a controller holds no store:

```blood
@derive(std.Json)
struct CloseMonth { month: str }

fn close_month(month: str) -> str needs { artery.durable.Runs } fails { artery.Failure } {
    artery.durable.start_once<CloseMonth>("close_month", CloseMonth { month: month.clone() }, "close-$month")?
}

fn close_december() -> str
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } fails { artery.Failure } {
    provide { artery.durable.sql.SqlRuns(artery.durable.sql.SqlStore.new()) } {
        close_month("2026-12")?
    }
}
```

The same questions with no layer: `store.answer_for("", question)`. A database that fails is
`Unavailable`, a row that cannot be read `Broken`, and no message holds SQL or data of a run.

**Trying a failed run again.** `store.retry(run_id, now_ms)`, or `artery.durable.retry(run_id)`,
takes a `failed` run only. It becomes `pending`, due at once, and its count of claims without
progress starts again. A worker then replays it: completed steps answer what they answered and
the failed step executes. The step keeps its count of attempts, so one that had used all of
`retrying(3, ..)` gets one more try each time. A step whose failure the body had caught executes
again too.

| A question carries | At most |
| --- | --- |
| Input or signal payload | 1 MiB of JSON |
| Workflow name | 126 characters, not starting with `@`; with the app's key and two more, 191 |
| Idempotency key | 400 characters, not starting with `@` or `schedule:` |
| Signal or schedule name | 191 characters |
| Runs of one page | 100 |

## Runs of other apps

An app can keep the runs of others in its own database. A run of `close_month` of the app
`billing` is stored as `@billing/close_month` (`artery.durable.stored_name`), and its key the same
way, so two apps may use the same key.

`store.answer_for("billing", question)` answers for that app alone. It sees names as the app wrote
them. A run or schedule of another app, or of this one, answers as one that does not exist: it is
not found, listed, counted or changed. `""` never sees an `@` run. `answer_for` **does not
authenticate**: decide from the caller's credentials which `app` to pass, never from the request.

A worker with no `workflows`, and `claim_due`, leave the runs of other apps alone. To execute
them here, name them:

```blood
fn billing_worker() -> artery.durable.sql.Worker {
    artery.durable.sql.Worker { name: "w1", workflows: [artery.durable.stored_name("billing", "close_month")] }
}
```

A schedule belongs to the app of its workflow. Its name is one for the whole database, and is
shown as it is: give the schedules of apps names that cannot meet, such as `billing.nightly`.

What still shows every app, by stored name: the program's own `list_runs`, `list_schedules`,
`get_run` and the [MCP tools](#mcp-tools).

On PostgreSQL and MySQL, a claim with no names that finds runs of other apps among the oldest
due holds their row locks until it commits. A worker of that app looking in that moment skips
them and takes them on its next look.

### What the questions cost

| Question | Queries | Index |
| --- | --- | --- |
| `Start` | 1 on PostgreSQL, 3 elsewhere; with a key 5 | key, id |
| `Signal`, `Cancel`, `Retry` | 1 more than the store's own | id |
| `Run` | 4 (SQLite), 5 | id |
| `Runs` | the counts, the page, and 1 with `before` | see below |
| `Schedules` | 2 | schedules are read whole |

- **Page.** PostgreSQL, MySQL and MariaDB read it in one query. On SQLite with no `workflow`
  asked for, it is one query for each workflow of the app and one more to find each name, on
  `durable_runs_workflow`: Blood's SQLite takes the order from an index for one workflow only.
  With a `status` it may use `durable_runs_status`, and then reads every run in that status.
- **Counts.** One `GROUP BY` over every run of the app. For `""` it reads every run of the database.
- **PostgreSQL** compares the names of an app byte by byte (`COLLATE "C"`), whatever the
  database's collation, so no index on `workflow` serves that range.

Measured on SQLite in memory, a development build on a busy machine, 20,000 runs. A page is 50
runs and the counts:

| | Time |
| --- | --- |
| Page of an app with all 20,000 | 10 to 20 ms, most of it the counts |
| The same, `status: failed` (2,000 runs) | 17 to 34 ms |
| Page of an app with 10 runs among 20,000 of this app | under 1 ms |
| `""` with 10 runs among 20,000 of another app | 9 to 13 ms |
| Claim of 5 with 20,000 due runs of another app | 0.1 to 0.4 ms |

Before this, the same claim took about 0.2 ms and took the other app's runs.

## Schedules

A schedule starts a workflow run at the times of a cron expression in a time zone, once among all
the workers that have it.

```blood
fn work_reports() -> ()
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { artery.cron.Bad } {
    let digest = artery.durable.sql.schedule("digest", "0 8 * * mon-fri", "America/Sao_Paulo")
        .runs<u64>("digest", 7)?
    let config = artery.durable.sql.Worker { name: "w1", workflows: ["digest"], schedules: [digest] }
    let _ = artery.durable.sql.SqlStore.new().work(config, { claim => try perform(claim) })
}
```

The expression, the zone and daylight saving are those of
[`artery.cron`](../artery-cron/README.md). `runs` fails, saying what is wrong, so a program with a
mistake does not start. Its second argument is the input of every run, the workflow's typed value.

The table is new and separate. Add it after the numbers you have (a program without schedules
needs nothing):

```blood
let list = artery.durable.sql.migrations(1, sql.Db.dialect())
for one in artery.durable.sql.schedule_migrations(3, sql.Db.dialect()) {
    list.push(sql.Migration { version: one.version, name: one.name.clone(), up: one.up.clone() })
}
```

`perform` is your function that runs a claim with `work_claim`, as under [A worker](#a-worker).

- The run is started in the transaction that moves the schedule on, with the idempotency key
  `schedule:<name>:<time>`. A crash neither loses nor doubles it.
- **The first start starts nothing**: it notes the next time, as does a change of the expression or
  zone.
- Times that passed while no worker ran give one run.
- While the last run a schedule started is `pending`, `running` or `waiting`, a time is skipped.
  `.overlapping()` on the schedule starts it anyway. A `failed` run does not hold the next one.
- Two schedules of one name in one worker stop it at the start (an assertion). Across workers,
  one name is one schedule: give them the same definition.
- A worker starts runs between the runs it executes, so a long step delays its schedules; another
  worker with the same ones does not wait.
- A missing table shows only as `worker_error` events.
- A clock badly wrong on one machine behaves as said for
  [periodic jobs](../artery-queue-sql/README.md#periodic-jobs); the key keeps a time from getting
  two runs.

A schedule **taken out of the code** no longer starts runs, since only a worker that has it does.
It stays in the list, with `active: false` once no worker has had it for three minutes, until
`forget_schedule`. Put back without that, it counts the times it missed as one.

```blood
let store = artery.durable.sql.SqlStore.new()
let all = store.list_schedules(now_ms)?          // name, next, last, last run id, paused, active
let _ = store.pause_schedule("digest")?          // stays paused through a deploy
let _ = store.resume_schedule("digest", now_ms)? // does not make up for what it skipped
let _ = store.run_schedule_now("digest", now_ms)?
let _ = store.forget_schedule("digest")?
```

`Worker.jobs` or `schedules`? A **job** is a function of the worker process: every worker runs its
own, every so many milliseconds, and nothing is recorded. Use it for upkeep that is safe to run
twice. A **schedule** is a workflow run: one for all the workers, at a time of day, with steps that
survive a crash and a record of what happened.

## Roles

`Role.parse` reads a setting: `standalone` (also when unset or empty), `api` or `worker`.
Anything else fails, so a mistyped role does not start a worker.

| Role | Serves requests | Executes steps |
| --- | --- | --- |
| `Api` | yes | **no**: `start`, `signal`, `cancel` and the reads only need the database |
| `Worker` | no | yes |
| `Standalone` | yes | yes, in a task of its own |

One `main` for the three. It uses `work` from above and `artery.server.serve_until`:

```blood
layer Api: artery.server.Site needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        let started: Option<str> = try artery.durable.sql.SqlStore.new().start<str>("order", request.raw() ?? "", artery.durable.sql.now_ms())
        match started {
            .Some(id) => artery.http.HttpResponse.new().ok(id)
            .None => artery.http.HttpResponse.new().status(500)
        }
    }
}

/// Starts, signals and reads runs; executes none.
fn serve() -> ()
    needs { sql.Db, std.sys.Clock, std.sys.Net, std.sys.Poll, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { std.sys.IoError } {
    provide { Api } {
        artery.server.serve_until(3333, artery.server.Options {}, { _ => () }, { => artery.durable.sql.Stop.requested() })?
    }
}

fn run(role: artery.durable.sql.Role) -> ()
    needs { sql.Db, std.sys.Clock, std.sys.Net, std.sys.Poll, std.tasks.Tasks, artery.diagnostics.Events, artery.durable.sql.Stop }
    fails { std.sys.IoError } {
    match role {
        .Api => serve()?
        .Worker => work("worker-1")
        .Standalone => {
            scope {
                let worker = fork { work("standalone") }
                let served: Option<()> = try serve()
                // A server that could not start must stop the worker too.
                artery.durable.sql.Stop.request()
                std.tasks.Task.join_ok(move worker)
                if served is .None { fail std.sys.io(std.sys.IoKind.Invalid, "the server did not start") }
            }
        }
    }
}

pub fn main() -> u8 needs { std.sys.Host } {
    try {
        let role = artery.durable.sql.Role.parse(std.sys.Env.var("APP_ROLE"))?
        provide { artery.diagnostics.Events.Silent } {
            // Opening fails `Busy` while another process is opening the same file.
            let attempts: u64 = 0
            while attempts < 100 {
                let ended: bool = try {
                    provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) } {
                        // The tables are made before the processes start: see below.
                        provide { artery.durable.sql.Stop.OnSignals } {
                            provide { std.tasks.PoolTasks } { run(role)? }
                        }
                    }
                    true
                } catch {
                    sql.Error.Busy => false
                    _ => ?
                }
                if ended { return 0 }
                attempts += 1
                std.sys.Clock.sleep(std.time.millis(100))
            }
        }
        1
    } catch {
        _ => 1
    }
}
```

- **One signal watcher.** Use `serve_until`, not `artery.server.serve`: a second watcher takes
  signals away from `Stop`.
- Provide `Stop.OnSignals` before `std.tasks.PoolTasks`, so that every thread leaves the signals
  to it.
- **Make the tables before the processes start**, in a command of its own: two processes running
  `sql.migrate` at once are not safe. `Standalone` is one process and may do it at its start.
- On SQLite, opening can fail `Busy` while another process opens the same file: try again, as
  above.

### Standalone, honestly

The worker is a task, on a thread of its own, sharing the database handle with the server. A step
that sleeps, computes or waits for another service holds up no answer. Measured on one machine,
native, SQLite on disk, while a 5 second step ran:

| | 200 reads of a run | 50 starts |
| --- | --- | --- |
| 8 CPUs, sleeping step | p50 0.9 ms, p99 5.4 ms, max 10.7 ms | p99 3.8 ms, max 6.1 ms |
| 1 CPU, sleeping step | p50 0.8 ms, p99 3.2 ms, max 3.8 ms | p99 3.2 ms, max 4.8 ms |
| 8 CPUs, busy loop | p50 0.6 ms, p99 1.4 ms, max 1.8 ms | p99 1.1 ms |
| 1 CPU, busy loop | p50 0.5 ms, p99 2.6 ms, max 3.9 ms | p99 2.1 ms, max 3.6 ms |

What it does not solve:

- **A step that keeps a database transaction open, or runs a slow query, holds up the API too.**
  SQLite has one writer, and every read of a run takes it. PostgreSQL has a bounded pool.
- There is one worker task: runs execute one at a time.
- A step that traps or kills the process takes the API with it.

For anything that matters under load, run `api` and `worker` processes.

## Several workers

Start as many as you like, on one machine or several (on several, use a server: PostgreSQL,
MySQL or MariaDB). Workers may
take different `workflows`; a backlog of one workflow costs the claims of the others nothing.
Make sure every workflow has a worker: one that none takes waits forever.

Since 0.29.0 a step is written another way, so this was tested again: 300 runs with steps, a sleep
and a wait, 4 processes of 3 threads, one killed with `kill -9` every 0.2 to 0.7 seconds for 20
seconds, on PostgreSQL, MySQL, MariaDB and SQLite. Every run completed, none twice, and only steps
that were executing when their process died ran again.

Before, with 0.8.0: 3 starting and signalling 300 runs of 3 workflows, 5 workers with
different workflows, one of them stopped with SIGTERM or `kill -9` every 0.15 to 0.6 seconds, on
SQLite and on PostgreSQL, also with PostgreSQL stopped for 4 seconds in the middle. Every run
completed, no committed step ran again, no step ran in a worker of another workflow, repeated
executions never outnumbered the `kill -9`s, and a worker stopped with SIGTERM held nothing
afterwards (except, during the outage, what it could not give back).

## Upgrading from 0.7.0

0.8.0 adds a migration: a column and an index on `durable_runs`. `migrations(first, dialect)` now
answers two versions.

- If `artery_durable` is the last thing in your list of migrations, nothing changes: run
  `sql.migrate` before the new processes start.
- **If other migrations follow it, do not use `migrations`**: their version numbers would move and
  `sql.migrate` would refuse. Keep the old one in its place and add the new one at the end:

  ```blood
  let all: Vec<sql.Migration> = [artery.durable.sql.first_migration(1, sql.Db.dialect())]
  // ... your others, with the versions they always had, then:
  all.push(artery.durable.sql.upgrade_migration(9))
  ```

0.7.0 processes keep working on an upgraded database, so they can be replaced one at a time.

## Upgrading to 0.32.0

There is a migration: five columns on `durable_runs` and four tables. **Run it before the new processes
start**; the old ones go on working on the new tables. `migrations(first, dialect)` answers three versions now.

- If `migrations` is the last thing in your list, nothing changes in your code.
- **If other migrations follow it, do not use `migrations`**: their version numbers would move and `sql.migrate`
  would refuse. Keep the first two where they are and add the new one at the end:

  ```blood
  let all: Vec<sql.Migration> = [artery.durable.sql.first_migration(1, dialect), artery.durable.sql.upgrade_migration(2)]
  // ... your others, with the versions they always had, then:
  all.push(artery.durable.sql.options_migration(9, dialect))
  ```

  On MySQL the second is `artery.durable.sql.migrations(1, dialect)[1]`.

Replace every worker before you start runs in a queue or publish events.

## Upgrading to 0.31.0

The tables are the same. **Replace every worker before you start a workflow that has children or
undoes**: an older worker does not know what the run waits for. In a fleet, update the central app
first. Signal names that start with `@` are the engine's own now, and refused.

## How a run executes

The workflow is replayed, at most `step_budget` new steps execute (1 by default), what they did
is committed, and it is replayed again. No transaction is open while the workflow runs.

What a turn did is written on the condition that the run is as it was last seen: held by the same
claim, with no new signal. On PostgreSQL that is one statement; on the others, a transaction of
four or five. When the condition fails nothing is written, and the run is locked, read and written
in a transaction, which takes the signal or refuses the claim. A turn
that stopped only to be saved leaves the run `running`; it adds no run event, attempt or version,
and the workflow cannot tell: even a body that swallows its steps' failures has its answer for
that turn thrown away.

### What is guaranteed

- **A step whose result was committed never executes again.** With the default budget it is
  committed before the next step starts.
- **A step that was executing may execute again** (at least once): when the process dies, when
  the commit fails, when the claim is taken over or the run cancelled. Give its effects an
  idempotency key: `ctx.step_key()`, read just before the step, is the same on every execution of
  that step of that run. Run ids are `run-1`, `run-2`, ... of one database, so prefix the key with
  your application and environment if the other side is shared.
- With the default budget, what the body read before a step (`now_ms`, a signal) is committed
  before the step executes, so an execution after a crash sees the same.
- **Only the holder of a claim writes.** Every claim raises the run's fence, and a commit with an
  old fence fails `LeaseLost` and writes nothing.

### Limits of it

- A lease is renewed only when progress is committed. **It must exceed the longest step**, or
  another worker executes that step while the first still is.
- A lease that ended and that nobody has claimed is still its holder's: the work is kept.
- After a step failed and the body caught it, the rest of that turn is not committed step by step,
  but all at its end: a failed step executes again on every replay, so stopping would never end.
  A crash then repeats the steps of that turn.
- A step that kills the process is never recorded, so its retry policy does not count it. The
  worker's `max_attempts` ends it. With `claim_due` and your own loop, cap it yourself.
- `cancel` cannot interrupt a step: it finishes, and its result is not recorded.
- A signal of a name whose earlier signal is being consumed by a turn not yet committed is
  answered `Duplicate`. With the default budget that is between the body and its next commit.
- Leases and timers compare the clocks of the workers, so keep them in sync. Pass
  `artery.durable.sql.now_ms()`, or epoch milliseconds from the same clock, to `start`, `signal`
  and `cancel`.

### The cost of replay

A run of `n` steps replays `n (n - 1) / 2` recorded steps (19,900 for 200) and commits `n` times.
Measured with 0.29.0, native, trivial steps, the best of 5, on one machine:

| 200 steps | replays | SQLite in memory | PostgreSQL on localhost |
| --- | --- | --- | --- |
| budget 1 | 200 | 60 ms | 282 ms |
| budget 10 | 20 | 20 ms | 43 ms |
| budget 50 | 4 | 17 ms | 21 ms |
| budget 200 | 1 | 18 ms | 15 ms |
| `artery.durable` in memory | 1 | under 1 ms | |

A database on
disk or across a network costs more per commit. `SqlStore.new().with_step_budget(10)` trades:
a crash repeats up to the 10 steps since the last commit.

## Public API

| Function | What it does |
| --- | --- |
| `migrations(first, dialect)`, `MIGRATION_COUNT` | The tables, for `sql.migrate` (MySQL: `artery.orm.migrate`) |
| `first_migration(version, dialect)`, `upgrade_migration(version)`, `options_migration(version, dialect)` | The same three, one by one |
| `work(config, handle)`, `work_with_jobs(config, handle, job)` | The worker loop; answers `Worked` |
| `work_claim(claim, body)` | `run_claimed_with` that stops between steps when `Stop` is requested |
| `Worker`, `Job`, `Worked` | Settings and counts of the loop |
| `Stop`, `Stop.OnSignals`, `Stop.Manual` | `requested()`, `request()` |
| `Role`, `Role.parse(value)`, `RoleError` | What a process does |
| `SqlStore.new()`, `with_step_budget(n)`, `with_lease(ms)` | Budget 1 and a 30 s lease unless said otherwise |
| `start`, `start_with_key` | Create a `pending` run; one run per key, also when raced |
| `start_with(workflow, input, options, now_ms)` | With a priority, a time, tags or a queue. Fails `QueueFull` |
| `queue_now(key)`, `set_queue_limit(key, limit, now_ms)` | How a queue is, and changing it |
| `publish(event, payload, now_ms)` | Give an event to the runs that wait for it |
| `send(workflow, key, first, payload, now_ms)` | A letter to the run of a key |
| `update(run_id, name, payload, now_ms)` | A value for a run that waits for it |
| `retry_with(run_id, input, now_ms)`, `cancel_all(wanted, undo, now_ms)` | Another run like this one; cancel all that are found |
| `keep_step(claim, mark, output)` | [A step that happens once](#a-step-that-happens-once) |
| `on_event(event, workflow)`, `note_trigger`, `forget_trigger` | [Events that start runs](#events-that-start-runs) |
| `expire(now_ms)` | Cancel the runs whose `within_ms` is over, as workers do every second |
| `labels(run_id)`, `latest_run(run_id)` | Tags and attributes; the run that goes on for this one |
| `start_all(runs, now_ms)`, `RunToStart` | Create many runs in one go |
| `work_many(threads, config, attend)`, `Seat`, `Stop.At(seat)` | [Many runs at once](#many-runs-at-once) |
| `get_event<T>(run_id, key)` | The last value a run published |
| `run`, `resume` | Execute one run; `Busy` while somebody holds it |
| `claim_due(worker, limit, lease_ms)` | Claim runs of this app that are pending, due or abandoned |
| `claim_due_for(worker, workflows, limit, lease_ms)` | The same, for the named workflows |
| `renew_claim(claim)` | Start a claim's lease again |
| `run_claimed(claim, workflow)`, `release(claim)` | Execute a claim, or give it back |
| `signal`, `cancel`, `cancel_undoing` | As in `Engine` |
| `retry(run_id, now_ms)` | Try a `failed` run again |
| `answer_for(app, question)`, `SqlRuns(store)` | [Runs from anywhere](#runs-from-anywhere), of one app |
| `get_run`, `history`, `events`, `list_runs(filter)` | Read |
| `delete_run`, `prune(before_ms)` | Remove runs with their steps, signals and events |
| `snapshot(request)` | A `MemoryRunStore` for one of the durable MCP tools |
| `now_ms()` | The clock the store uses, in epoch milliseconds |

`Engine.tick` has no counterpart: `claim_due` is the scheduler. Failures of the database are
`sql.Error`, refusals `artery.durable.WorkflowError`, and the store's own `StoreError`
(`Busy`, `LeaseLost`, `Corrupt`). A `run` that fails with a database error keeps its lease until
it ends.

`list_runs` loads every run that matches, with its steps, in two statements that are not one
snapshot. `get_run` and `history` take the run's write lock while they read.

## MCP tools

```blood
artery.durable.call_durable_tool(store.snapshot(request)?, request)
```

`durable_list_runs` loads the page asked for and counts the matches in the same statement;
`durable_get_run` loads the one run with all its steps.

`artery.durable.sql.schedule_tools()` adds `durable_list_schedules`, read-only, also under the role
`durable:read`; answer it with `store.call_schedule_tool(request, now_ms)?`. It is apart from the
others because it needs the table of schedules. Inputs are not shown.

## Tables

`durable_runs`, `durable_steps`, `durable_signals`, `durable_events` and `durable_counters`
(the next run number, which every `start` locks until it commits). With schedules, also
`durable_schedules`.
0.32.0 added `durable_labels` (tags, attributes, and who waits for an event), `durable_queues` (their
limits), `durable_published` (events, until `prune`) and `durable_triggers`.

## Tests

```sh
blood test packages/artery-durable-sql --engine native
# The same checks on servers, each in a database of its own, whose tables are dropped:
PG_URL=postgres://... ARTERY_MYSQL_URL_DURABLE=mysql://... ARTERY_MARIADB_URL_DURABLE=mariadb://... \
    blood test packages/artery-durable-sql --engine native --timeout 300
```

`examples/orders/try.sh` runs an API and two workers and kills one.

On MySQL 8.4 and MariaDB 11.4, with real processes: 3 starting, signalling and cancelling
thousands of runs, 5 workers, one process killed with `kill -9` or SIGTERM every 0.15 to 0.6
seconds, also with half of their connections cut now and then. No run was lost, no committed
step ran again, and no run completed twice.

Schedules were tried with three worker processes on each of the four databases, with clocks
running 30 times as fast and up to 9 seconds apart, one killed with `kill -9` every 0.4 to 2
seconds and all of them down for a while: no time got two runs, only the time down was missed (one
run made up for it), and every run completed.

## Missing

Stopping cannot interrupt a step.

## Module layout

Package `artery-durable-sql` (implementation in `at_once.blood`, `execute.blood`, `follow.blood`, `mail.blood`, `mysql.blood`, `options.blood`, `remote.blood`, `role.blood`, `rows.blood`, `runs.blood`, `schedules.blood`, `schema.blood`, `stop.blood`, `store.blood`, `tools.blood`, `worker.blood`; tests in `follow_tests.blood`, `limits_tests.blood`, `loop_tests.blood`, `mail_tests.blood`, `many_tests.blood`, `options_tests.blood`, `runs_tests.blood`, `schedules_tests.blood`, `server_tests.blood`, `sqlite_tests.blood`, `store_tests.blood`, `support_tests.blood`, `workers_tests.blood`).
