Cache, rate limits, locks and sessions that every process of an app shares and that survive a
restart. Each on SQLite, PostgreSQL, MySQL, MariaDB, or in memory;
[`artery.state.redis`](../artery-state-redis) has them in Redis.

```blood
namespace shop

@derive(std.Json)
struct Comment { text: str }

@derive(artery.Input)
struct NewComment { @artery.Input(min: 1, max: 500) text: str }

@derive(artery.Controller)
service Comments {
    @artery.get(path: "/comments")
    fn list_comments() -> Vec<Comment> fails { artery.Failure }

    @artery.post(path: "/comments", status: 201)
    fn create_comment(headers: artery.state.Cookies, body: NewComment) -> Comment fails { artery.Failure }
}

layer CommentsController: Comments
    needs { sql.Db, artery.state.Cache, artery.state.Limit, artery.state.Lock, artery.state.Sessions, artery.diagnostics.Events } {
    fn list_comments() -> Vec<Comment> fails { artery.Failure } {
        artery.state.Cache.remember("comments", 60, { => newest()? })?
    }

    fn create_comment(headers: artery.state.Cookies, body: NewComment) -> Comment fails { artery.Failure } {
        let session = artery.state.Sessions.open(headers)?
        let user: str = artery.state.Sessions.require_user(session)?
        artery.state.Limit.allow("comment:$user", 3, 60)?
        artery.state.Lock.hold("comments:$user") { => add(body.text)? }?
        artery.state.Cache.forget("comments")?
        Comment { text: body.text.clone() }
    }
}

@derive(sql.Row)
struct Row { text: str }

fn newest() -> Vec<Comment> needs { sql.Db } fails { artery.Failure } {
    artery.or_broken({ => try read() })?
}

fn read() -> Vec<Comment> needs { sql.Db } fails { sql.Error } {
    let out: Vec<Comment> = []
    for row in sql"SELECT text FROM comments ORDER BY id DESC LIMIT 20".query_as<Row>()? {
        out.push(Comment { text: row.text.clone() })
    }
    out
}

fn add(text: str) -> () needs { sql.Db } fails { artery.Failure } {
    artery.or_broken({ => try insert(text) })?
}

fn insert(text: str) -> () needs { sql.Db } fails { sql.Error } {
    let _ = sql"INSERT INTO comments (text) VALUES ($text)".exec()?
}
```

- `Limit.allow` fails 429 by itself, with `retry-after`.
- `Lock.hold` fails 409 when somebody else holds the lock for more than 5 s.
- `require_user` fails 401.

[`examples/state`](../../examples/state) is a whole server like this.

## Add it to an app

```sh
blood pkg add github:DavideCarvalho/artery@v0.17.0 --name artery.state --path packages/artery-state
```

It asks for `caps: [.Clock, .Random]` (time, and random session ids). `pkg add` prints the
`grants` for what it depends on.

**Tables.** Give them the number after your last migration. In an app made by `artery new`, in
`migrations.blood`:

```blood
let library = artery.login.sql.migrations(1, dialect)
for jobs in artery.queue.sql.migrations(2, dialect) { library.push(jobs.clone()) }
for state in artery.state.migrations(4, dialect) { library.push(state.clone()) }   // after your 3
```

Without them every call answers 500.

**Layers.** Over each thread's database connection, around your controllers:

```blood
provide { artery.state.Cache.Sql, artery.state.Limit.Sql, artery.state.Lock.Sql, artery.state.Sessions.Sql } {
    seat.attend()
}
```

Provide only those you use. They need `sql.Db`, `std.sys.Clock`, `std.sys.Random` and
`artery.diagnostics.Events`. `Sessions.SqlWith(artery.state.SessionSettings { secure: false })`
for plain HTTP on your own machine.

**Memory**, for tests or an app that is one process. The layers take it from a parameter,
not from a local:

```blood
fn in_memory(memory: artery.state.Memory) needs { std.sys.Clock } {
    provide { artery.state.Cache.Memory(memory), artery.state.Limit.Memory(memory) } { .. }
}
```

Make it once with `artery.state.Memory.new()` before the threads start, and `close()` it when
they have stopped. It is linear, so catch what can fail between the two.

## What to know

**Call the stores outside your transactions.** A layer keeps the connection it was made with.
Inside `artery.orm.Atomic`, a store call fails 500 on SQLite. On PostgreSQL it works if the
pool has a second connection, and is not rolled back with your transaction. So: commit, then
`forget`. Take the lock, then open the transaction.

**Which clock counts.** On PostgreSQL, the database's: machines that disagree about the time
still agree on when something ends. A SQLite file is on one machine, so it is that machine's
clock. SQLite's own `'now'` cannot be used: under `sql.sqlite` in Blood 0.0.19 it stays at one
moment.

**Old rows** are removed by later writes: the first write of each thread and each hundredth
after it take up to 200 expired ones with them. No job to run. A table nobody writes to keeps
its last old rows.

**When the database fails** the caller gets a plain 500 (`artery.Failure.Broken`) and the cause is
in the event `state:failed`, which the dashboard shows. `artery.orm.Watched` shows the query.

### Cache

- Among all processes one computes a missing value and the others wait for it. When a value
  has expired, one computes and the others get the old one, for up to a minute (or the time to
  live, when that is shorter).
- A process that dies while computing holds the others for 30 s, then another computes. One
  that takes longer than 30 s is not stopped; another computes too.
- `forget` and `forget_tag` also cancel a computation that is under way, so it cannot store
  what was read before the change. Call them after the change is committed.
- A stored value that no longer reads as the type asked for is computed again.
- There is no limit on size: entries go when they expire. Give keys a time to live that fits.

`remember`, `remember_tagged`, `get`, `put`, `put_tagged`, `forget`, `forget_tag`, `clear`.

### Limits

One statement for each call, exact however many processes ask at once. The window opens at the
first request and does not slide. A refused request is counted too. `allow`, `allow_or_block`,
`hit` (answers where the key stands, never 429), `status`, `reset`.

A limit counted before a crash stays counted.

### Locks

- The lease of `hold` is 30 s and the wait 5 s; `hold_for` takes your own.
- Nothing renews a lease behind your back. A long body calls `held.renew()?` between steps.
- A holder that stalls past its lease can be overtaken. It learns this when it renews, or at
  the end: `hold` then fails 409, **after** the work was done. To keep that work out:
  - on this database, call `artery.state.guard(held)?` inside the transaction that writes. It
    passes only for the holder, and nobody else can take the lock until the commit;
  - elsewhere, send `held.fence` along and refuse a number smaller than one already seen.
    It only grows for a key.
- A process that is killed frees its locks when their leases end.
- Not reentrant: taking a key you hold waits, then fails 409.

### Sessions

- The cookie is `__Host-session` (`HttpOnly; Secure; SameSite=Lax`) with 256 random bits. The
  database has only their SHA-256.
- `sign_in` gives a new id, ends the old one, and drops what another user left.
- `sign_out_everywhere(user)` ends every session; a request already running cannot restore one.
- A session ends 2 h after its last use, and 30 days after it began.
- Two requests of one session at once: the last to save wins.
- These are sessions of their own, not those of `artery.login`, which keeps its own.
- `SameSite=Lax` stops most requests from other sites, not all: see `artery.web`.

`open`, `user`, `require_user`, `sign_in`, `sign_out`, `sign_out_everywhere`, `save`, `reply`;
values with `artery.session.Session.put`, `get_option`, `flash` and the rest.

### Events

Published under the names of the in-memory modules: `cache` (`hit`, `miss`, `set`, `forget`),
`limiter` (`allowed`, `blocked`, `reset`), `lock` (`acquired`, `conflict`, `released`,
`expired`) and `session` (`created`, `loaded`, `invalid`, `rotated`, `destroyed`). No session id
is in one. `state:failed` says why the database refused.

## Beside the modules it is made of

`artery.cache`, `artery.session`, `artery.limiter` and `artery.lock` are unchanged, apart from
a new `artery.session.Session.restore`. This package is separate so that apps that use them
need no new capability.

## What it costs, and when memory is better

Microseconds for each call, one thread, optimised build, on one Linux machine with PostgreSQL
16 on the same machine over TCP. A slower disk or a network changes them; run your own.

| call | memory | SQLite file | PostgreSQL | statements (SQLite / PostgreSQL) |
| --- | ---: | ---: | ---: | --- |
| `Cache.remember`, stored | <1 | 10 | 27 | 1 |
| `Cache.remember`, computed | <1 | 138 | 2116 | 3 |
| `Cache.put` | <1 | 52 | 1279 | 4 |
| `Cache.forget` | <1 | 9 | 106 | 4, nothing to remove |
| `Limit.allow` | <1 | 27 | 1072 | 1 |
| `Lock.hold` around nothing | <1 | 146 | 2680 | 7 / 3 |
| `Sessions.open`, stored | <1 | 9 | 63 | 1 |
| open, change, `save` | 1 | 49 | 1568 | 2 |
| new session, `sign_in`, `save` | 1 | 113 | 1414 | 1 or 2 |

Statements count `BEGIN` and `COMMIT`. A PostgreSQL write waits for the disk. A write that
sweeps takes up to about 10 ms more.

With 22 000 cache entries: `forget_tag` of an empty tag took 0.2 ms on SQLite and 1 ms on
PostgreSQL; of a tag on 20 000 of them, 340 ms and 40 ms.

**Use memory** when one process serves the app and it may forget everything at a restart, or
when a call must cost microseconds: a cache of something cheap to compute again. Note that
with several processes, memory limits multiply by their number, locks exclude nothing between
them, and a session is known to one of them only.

A cache that costs more than what it saves is a loss: a query that takes 50 µs is not worth
caching in a database.

## Tests

```sh
blood test packages/artery-state
PG_URL=postgres://user:password@127.0.0.1:5432/empty_database blood test packages/artery-state
```

It drops and creates its tables. `examples/state/proof.py` runs four processes on one database
and kills them with `-9`.

MySQL and MariaDB: `ARTERY_MYSQL_URL_STATE`, `ARTERY_MARIADB_URL_STATE`, each a database of
its own, emptied by the test. Create the tables with `artery.orm.migrate`. The server's clock
counts, as on PostgreSQL. A key of the cache, the limits or the locks has at most 383
characters there. Tested with 16 threads on one limit and one lock, and with three processes
using the cache, a limit and a lock, killed with `kill -9` as described for
[`artery.queue.sql`](../artery-queue-sql/README.md): no locked write was lost, no fence went
back, and the limit was not passed. Timings beside PostgreSQL's are in
[`artery.mysql`](../artery-mysql/README.md#how-fast).

## Module layout

Package `artery-state` (implementation in `cache.blood`, `limit.blood`, `lock.blood`, `memory.blood`, `schema.blood`, `sessions.blood`, `sql.blood`; tests in `store_tests.blood`).
