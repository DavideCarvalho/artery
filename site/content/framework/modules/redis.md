A connection to Redis that opens when first used, opens again when it breaks, and does not
wait for ever. The stores in [`artery.state.redis`](../artery-state-redis) and
[`artery.broadcast.redis`](../artery-broadcast-redis) are built on it. It uses Blood's `redis`
client. Redis 7 or newer; tested on 8.0.5.

```blood
fn with_redis(seat: artery.server.Seat)
    needs { tls.Tls, std.sys.Env, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots } {
    let .Some(url) = std.sys.Env.var("REDIS_URL") else { return }
    let made: Result<artery.redis.Settings, artery.redis.Problem> = try artery.redis.Settings.new(url, "shop:", artery.redis.Options {})
    let .Ok(settings) = move made else { return }
    provide { artery.redis.Redis.At(settings) } {
        // the stores, then your controllers
    }
}
```

`main` gives `tls.Tls` once, for the whole program: `provide { tls.Unaudited, std.sys.Host, .. }`, or
`tls.Disabled` when Redis is reached without TLS.

## Settings

`Settings.new(url, prefix, options)`. There is no default address: read `REDIS_URL` yourself, as
above. It is not read for you, so that the package asks for no access to your environment.

The address is `redis://[user:password@]host:port[/db]`, or `rediss://` for TLS 1.3 with a
certificate the machine trusts (Blood's TLS is not audited, and this was not tried).

| Option | Default | |
| --- | ---: | --- |
| `connect_timeout_ms` | 1000 | |
| `timeout_ms` | 1000 | the longest one command may take |
| `cooldown_ms` | 1000 | after no answer, calls fail at once for this long |

Give each app and environment its own prefix (`artery.redis.PREFIX` is `artery:`).

## One connection for each thread

`Redis.At` holds one. Provide it on each thread, as you do with the database. There is no pool.
A connection quiet for more than a second is pinged before it is used, so that one that a
restart of Redis broke is replaced before anything that must not be sent twice is sent on it.

## What is sent twice

Only a command the caller marks as safe to send twice (`Redis.call(true, ..)`), once, on a new
connection, when the old one broke: reads, deletes, the cache's claim, renewing a lock and
extending a session. Counting a limit, taking or releasing a lock, publishing and writing a
session or a value are never sent twice: they fail `Unsure` when no answer came.

`Unsure` means what it says. A Redis that hangs may run the command when it wakes.

## Failures

`Problem.Down` (not sent), `Unsure` (sent, no answer), `Refused` (Redis said no: `OOM`,
`LOADING`, ..) and `Address`. None carries the password or what was sent: a bad address is not
quoted, and an error of Redis is cut where it would quote the arguments. After `READONLY`
(a primary that became a replica) the connection is dropped, so the address is looked up again.

Not for Redis Cluster, and no Sentinel: give the address of the primary.

## Tests

```sh
REDIS_URL=redis://127.0.0.1:56389 blood test packages/artery-redis
```

Use a Redis made for tests: one test closes its other clients. Without `REDIS_URL` the tests
that need a server say they were skipped and connect to nothing.

## Module layout

Package `artery-redis` (implementation in `link.blood`, `service.blood`, `settings.blood`; tests in `link_tests.blood`).
