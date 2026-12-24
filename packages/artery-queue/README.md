# artery.queue

Background jobs: "do this later". This package is what a job is and how its handler is
written, plus a store in memory for tests. To keep jobs in a database and run them, add
[`artery.queue.sql`](../artery-queue-sql/README.md). For a process of several steps that wait for
each other or for a person, use `artery.durable`.

## A job

A struct that derives `std.Json` and has a name:

```blood
@derive(std.Json)
struct Welcome {
    email: str
}

impl artery.queue.Job for Welcome {
    fn name() -> str { "welcome" }
}
```

The name is stored with each job. If you change it, jobs already queued have no handler. The
same for the fields: a stored job that no longer reads as the struct goes to the failed list.

## A handler

A handler is an ordinary function that uses what it needs. One function of yours takes every
claimed job and has one line for each kind:

```blood
fn handle(mut claim: artery.queue.Claim) needs { sql.Db, http.Client } {
    claim.on({ job => try send_welcome(job) })
    claim.on({ job => try make_report(job) })
}
```

`on` runs the closure when the job is of the type the closure takes. The job succeeds when the
closure answers `.Ok`, and fails with the error's text on `.Err`. A job that no `on` takes counts
as a failure.

`try` keeps the error of a function that fails in one way only. For one that can fail in several,
give it `fails { artery.queue.Failed }` and turn each error into it:

```blood
fn send_welcome(job: Welcome) -> () needs { sql.Db, http.Client } fails { artery.queue.Failed } {
    let user = artery.queue.check(try sql"SELECT id FROM users WHERE email = ${job.email}".scalar<u64>())?
    let response = artery.queue.check(try http.Client.execute(welcome_request(user)))?
    if !response.is_ok() {
        fail artery.queue.Failed { message: "the mail provider answered ${response.status}" }
    }
}
```

The error text is stored with the job. Keep secrets out of it.

## At times

`every` pushes a job once each period, and `cron` at the times of a cron expression in a time
zone. Both go in the workers' settings, and both are run by
[`artery.queue.sql`](../artery-queue-sql/README.md#periodic-jobs); the `Memory` store runs
neither.

```blood
artery.queue.every(3_600_000, Cleanup { days: 30 })
artery.queue.cron("0 8 * * mon-fri", "America/Sao_Paulo", SendDigest {})
```

## In tests

`Memory` keeps jobs in the process. `run_all` runs everything now, whatever its delay, a failing
job again until it is out of tries:

```blood
test "a welcome is retried while the provider fails" {
    let queue = artery.queue.Memory.new()
    let _ = queue.push_with(Welcome { email: "ana@example.com" }, artery.queue.Options { tries: 3 })
    let calls: u64 = 0
    let ran = queue.run_all({ mut claim =>
        claim.on({ _: Welcome => {
            calls += 1
            if calls < 3 { Result<(), str>.Err("down") } else { Result<(), str>.Ok(()) }
        } })
    })
    assert ran == artery.queue.Ran { done: 1 }
    assert calls == 3
}
```

Code that pushes with `artery.queue.sql.push` is tested against SQLite in memory with
`artery.queue.sql.run_all_now`, not with `Memory`.

## Public API

| Name | What it is |
| --- | --- |
| `Job` | The trait of a job: `fn name() -> str` |
| `Options` | `queue` (`default`), `priority` (0, higher first), `unique`, `delay_ms`, `at_ms`, `tries` (5) |
| `Claim`, `Claim.on(handle)` | A job handed to a worker; `id`, `queue`, `name`, `payload`, `attempt` (from 1), `tries`, `outcome` |
| `Outcome` | `Unhandled`, `Done`, `Error { message }`, `Unreadable { message }` |
| `Failed`, `check(result)` | A handler's failure with a message |
| `every(period_ms, job)`, `every_with(period_ms, job, options)`, `Every.named(key)` | A periodic job, for the workers' settings |
| `cron(expression, zone, job)`, `cron_with(expression, zone, job, options)` | A job at the times of [`artery.cron`](../artery-cron/README.md) |
| `Every.next_ms(after_ms)`, `Every.stamp()`, `refusal(every)` | For a store: the next time, what tells a change, and why workers cannot start |
| `Board`, `BoardJob`, `BoardAction` (`Count`, `List`, `Retry`, `Delete`), `BOARD_LIMIT` | What a dashboard asks of a store and is told; never a job's data |
| `Memory.new()`, `push`, `push_with`, `run_all(handle)`, `waiting()`, `failed()` | The store for tests; `run_all` answers `Ran { done, failed }` |
| `NewJob.of(job, options)`, `NewJob.run_at(now_ms)` | A job ready to be stored, for a store of your own |
| `backoff_ms`, `next_period`, `clip`, `Stored`, `DEFAULT_QUEUE`, `DEFAULT_TRIES`, `MAX_ERROR_BYTES` | What the stores share |

## Tests

```sh
blood test packages/artery-queue
```

## Redis

There is no Redis queue, on purpose. [`artery.queue.sql`](../artery-queue-sql) adds a job in the
same transaction as the change that causes it, so there is never one without the other. Redis,
used by [`artery.state.redis`](../artery-state-redis), cannot be part of that transaction.
