The cache, limits, locks and sessions of [`artery.state`](../artery-state), in Redis. The
services are the same, so controllers do not change: only what you provide does.

```blood
fn with_stores(seat: artery.server.Seat, settings: artery.redis.Settings)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots, artery.diagnostics.Events } {
    provide { artery.redis.Redis.At(settings) } {
        provide { artery.state.redis.Cache.Redis, artery.state.redis.Limit.Redis, artery.state.redis.Lock.Redis, artery.state.redis.Sessions.Redis } {
            // your controllers, then `seat.attend()`
        }
    }
}
```

[`examples/state`](../../examples/state) does this when `REDIS_URL` is set.

No tables and no migrations. Each operation is one Lua script or one command, so it is atomic,
and every time in it is Redis's: your processes need not agree about the time.

## Add it to an app

```sh
blood pkg add github:DavideCarvalho/artery@vX --name artery.state.redis --path packages/artery-state-redis
```

`caps: [.Clock, .Random]` for `artery.state`, `[.Clock, .Fs, .Net, .Random]` for `artery.redis`.
(Not tried from Git: it is not released.)

## Set up Redis

- `maxmemory-policy noeviction`. Under any other, Redis may drop a session (signed out), a lock
  (two holders), a limit (starts again) or the list `sign_out_everywhere` reads (**a session
  survives it**).
- Persistence, if a restart must not sign everybody out.

## When Redis cannot be reached

| | |
| --- | --- |
| `remember`, `get` | computed, or `None`. Every request computes: the database takes the load |
| `put`, `forget`, `forget_tag`, `clear` | 503, since going on would serve the old value later |
| `Limit` | 503. `Limit.RedisWith(.Allow)` lets everything through instead |
| `Lock` | 503. `Lock.RedisWith(.Allow)` grants locks that keep nobody out, with fence 0 |
| `Sessions` | 503 with `retry-after`, never "signed out" |

Limits and locks refuse by default: letting through would let anybody who can stop Redis guess
passwords without end, and would run twice what must run once. Every failure is the event
`state:failed`.

A 503 can come **after** the work: `Lock.hold` releases at the end, and `create_post` above
`forget`s after the commit. The change is made; what was cached lives until its time to live.

## What can be lost, and when

| Redis | Sessions | Limits | Locks | Cache |
| --- | --- | --- | --- | --- |
| no persistence, restarts | all signed out | start again | all free | empty |
| AOF `everysec`, or the machine stops | up to about the last second: a sign-in undone, or **a sign-out undone** | some counts | a lock just taken is free | the same |
| AOF `always` | kept | kept | kept | kept |
| failover to a replica | what had not reached it, as `everysec` | the same | **a lock can have two holders** | the same |

Replication in Redis is not synchronous, and these locks use one server. A lock here keeps two
requests from doing the same thing in normal work; it is not proof that they cannot.

**What protects the writes is the fence.** `held.fence` grows every time, also after Redis lost
everything, because it is never below Redis's clock in microseconds (it would not if that clock
were set back, or a promoted replica's were behind). Keep the last one with the row and refuse a
smaller:

```blood
let took = sql"UPDATE invoices SET fence = $fence WHERE id = $id AND fence < $fence".exec()?
```

`artery.state.guard` does **not** work here, since the lock is not in your database: it fails
500.

Also:

- A command that got no answer may still run. A lock taken that way stays taken until its lease
  ends.
- `clear` walks the keys with `SCAN` and removes those under the cache's prefix. It never uses
  `KEYS` or `FLUSHDB`. What is written while it runs may survive.
- `forget_tag` is one script: while it runs, Redis serves nobody else.

## What it costs

Microseconds for each call, one thread, optimised build, one Linux machine, PostgreSQL 16 and
Redis 8.0.5 (no persistence) on it over TCP. One run, on a machine busy with other work (load
about 20), so read them against each other.

| call | memory | SQLite file | PostgreSQL | Redis |
| --- | ---: | ---: | ---: | ---: |
| `Cache.remember`, stored | <1 | 5 | 45 | 50 |
| `Cache.remember`, computed | <1 | 153 | 2656 | 114 |
| `Cache.put` | <1 | 231 | 1324 | 61 |
| `Cache.forget`, nothing there | <1 | 11 | 153 | 55 |
| `Limit.allow` | <1 | 63 | 1377 | 58 |
| `Lock.hold` around nothing | <1 | 162 | 2370 | 107 |
| `Sessions.open`, stored | <1 | 6 | 24 | 74 |
| open, change, `save` | 2 | 63 | 1623 | 79 |
| new session, `sign_in`, `save` | 2 | 155 | 1217 | 56 |
| `forget_tag` of 20 000 entries | 1 200 | 409 000 | 75 000 | 29 000 |
| `clear`, 2 000 entries more | 25 | 11 000 | 6 000 | 9 000 |

Redis costs a round trip, so reads are no faster than PostgreSQL's here; writes are, because
they do not wait for the disk. With `appendfsync always` they would.

## Not here

`artery.queue` stays in SQL, where adding a job and the change that causes it are one
transaction. Redis cannot do that, so there is no Redis queue.

## Tests

```sh
REDIS_URL=redis://127.0.0.1:56389 blood test packages/artery-state-redis
python3 examples/state/proof.py ./state sqlite:/tmp/new.db        # with REDIS_URL set
python3 examples/state/redis_proof.py ./state 56392 /tmp/empty    # starts and kills its own
```

The first runs the checks `artery.state` makes of its SQL and memory stores, under a prefix of
its own. The second runs four processes and kills them with `-9`. The third kills and hangs
Redis. A failover was not tried.

## Module layout

Package `artery-state-redis` (implementation in `cache.blood`, `limit.blood`, `lock.blood`, `sessions.blood`, `shared.blood`; tests in `store_tests.blood`).
