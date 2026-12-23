# artery.durable.sql

Keeps the runs, steps and signals of `artery.durable` in a SQL database, on Blood's own `sql`
package, so workflows survive a crash and several workers can share them. Workflows are
written as before, and the rules are the library's own.

## Install

It is not part of the `artery` package.

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.diagnostics"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.7.0", path: "packages/artery-diagnostics" }
        }
        Dep {
            name: "artery.durable"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.7.0", path: "packages/artery-durable" }
        }
        Dep {
            name: "artery.durable.sql"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.7.0", path: "packages/artery-durable-sql" }
            caps: [.Clock]
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["artery.durable.sql", "artery.orm"], caps: [.Clock] }
    ]
}
```

Then run `blood pkg lock`. For PostgreSQL, use `sql.pg` in place of `sql.sqlite`, with the grants
of Blood's `sql.pg`.

## Usage

```blood
provide { std.sys.Clock.Live, artery.diagnostics.Events.Silent } {
    provide { sql.sqlite.Memory } {
        let _ = sql.migrate(artery.durable.sql.migrations(1, sql.Db.dialect()))?
        let store = artery.durable.sql.SqlStore.new()
        let id = store.start_with_key<u64>("order", 7, artery.durable.sql.now_ms(), "order-7")?
        let _ = work_once(store, "worker-1")?
        let _ = store.signal<str>(id, "approve", "ana", artery.durable.sql.now_ms())?
        let _ = work_once(store, "worker-1")?
    }
}
```

## A worker

```blood
fn charge(key: str, order: u64) -> i64 needs { sql.Db } fails { sql.Error } {
    sql"INSERT INTO charges (id, order_id) VALUES ($key, $order) ON CONFLICT (id) DO NOTHING".exec()?
}

/// The workflow: an ordinary function. Its steps use what it declares in `needs`: a database,
/// an HTTP client, a payment gateway.
fn fulfil(mut ctx: artery.durable.WorkflowCtx, order: u64) -> str
    needs { sql.Db } fails { artery.durable.WorkflowError } {
    // The same on every execution of this step, so a repeated one changes nothing.
    let key = ctx.step_key()
    let policy = artery.durable.StepPolicy.retrying(3, 1000)
    let _ = ctx.attempt<i64, sql.Error>("charge", policy, { => try charge(key, order) })?
    let approver = ctx.wait_for_signal<str>("approve")?
    ctx.step<str, artery.durable.WorkflowError>("ship", { => "order $order, approved by $approver" })?
}

/// Execute what is due now. Answers how many runs were claimed.
fn work_once(store: artery.durable.sql.SqlStore, worker: str) -> u64
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events }
    fails { sql.Error, artery.durable.sql.StoreError, artery.durable.WorkflowError } {
    let claims = store.claim_due(worker, 5, 60_000)?
    let taken_over: u64 = 0
    for claim in claims {
        // A run that keeps killing its worker never fails by itself.
        if claim.attempts >= 50 {
            let _ = store.cancel(claim.run_id, artery.durable.sql.now_ms())?
            continue
        }
        try {
            let _ = store.run_claimed_with<u64, str>(claim, { mut ctx, order => try fulfil(mut ctx, order) })?
        } catch {
            // Cancelled, or somebody else has it now: nothing of ours was written.
            artery.durable.sql.StoreError.LeaseLost { .. } => taken_over += 1
            _ => ?
        }
    }
    claims.len()
}

fn serve(store: artery.durable.sql.SqlStore, worker: str) -> ()
    needs { sql.Db, std.sys.Clock, artery.diagnostics.Events }
    fails { sql.Error, artery.durable.sql.StoreError, artery.durable.WorkflowError } {
    while true {
        if work_once(store, worker)? == 0 {
            std.sys.Clock.sleep(std.time.seconds(1))
        }
    }
}
```

`run_claimed`, `run` and `resume` take a value that implements `artery.durable.Workflow` instead.
A trait's function cannot declare `needs` in Blood, so its steps cannot use a service: prefer the
closure.

**The API and the workers may be different processes.** `start`, `signal`, `cancel` and the reads
only need the database, so your API never executes a step: give the same binary another entry, or
an environment variable, that runs `serve` above, and start as many of those as you like.

`claim_due` hands out runs of every workflow, so every worker must know every workflow of the
database. Keep `limit` small: the lease of a claim starts when it is made, so the last of a
long batch may be taken over before this worker reaches it (safe, but wasted).

## How a run executes

The workflow is replayed, at most `step_budget` new steps execute (1 by default), what they did
is committed, and it is replayed again. No transaction is open while the workflow runs. A turn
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
- A step that kills the process is never recorded, so its retry policy does not count it. Cap
  `claim.attempts`, as the worker above does.
- `cancel` cannot interrupt a step: it finishes, and its result is not recorded.
- A signal of a name whose earlier signal is being consumed by a turn not yet committed is
  answered `Duplicate`. With the default budget that is between the body and its next commit.
- Leases and timers compare the clocks of the workers, so keep them in sync. Pass
  `artery.durable.sql.now_ms()`, or epoch milliseconds from the same clock, to `start`, `signal`
  and `cancel`.

### The cost of replay

A run of `n` steps replays `n (n - 1) / 2` recorded steps (19,900 for 200) and commits `n` times.
Measured once, native, trivial steps, on one machine:

| 200 steps | replays | SQLite in memory | PostgreSQL on localhost |
| --- | --- | --- | --- |
| budget 1 | 200 | 117 ms | 471 ms |
| budget 10 | 20 | 39 ms | 74 ms |
| budget 50 | 4 | 35 ms | 40 ms |
| budget 200 | 1 | 26 ms | 26 ms |
| `artery.durable` in memory | 1 | under 1 ms | |

With budget 1 on SQLite in memory, 400 steps took 257 ms and 800 took 562 ms. A database on
disk or across a network costs more per commit. `SqlStore.new().with_step_budget(10)` trades:
a crash repeats up to the 10 steps since the last commit.

## Public API

| Function | What it does |
| --- | --- |
| `migrations(first, dialect)`, `MIGRATION_COUNT` | The tables, for `sql.migrate` |
| `SqlStore.new()`, `with_step_budget(n)`, `with_lease(ms)` | Budget 1 and a 30 s lease unless said otherwise |
| `start`, `start_with_key` | Create a `pending` run; one run per key, also when raced |
| `run`, `resume` | Execute one run; `Busy` while somebody holds it |
| `claim_due(worker, limit, lease_ms)` | Claim runs that are pending, due or abandoned |
| `run_claimed(claim, workflow)`, `release(claim)` | Execute a claim, or give it back |
| `signal`, `cancel` | As in `Engine` |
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

## Tables

`durable_runs`, `durable_steps`, `durable_signals`, `durable_events` and `durable_counters`
(the next run number, which every `start` locks until it commits).

## Tests

```sh
blood test packages/artery-durable-sql --engine native
```

The same tests were run on PostgreSQL. MySQL is not supported.
