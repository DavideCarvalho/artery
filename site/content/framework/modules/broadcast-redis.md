[`artery.broadcast`](../artery-broadcast) among several processes: what one publishes reaches
the WebSockets and event streams of all of them. Routes, rules and `publish` stay as they are.

```blood
fn work(seat: artery.server.Seat, bus: artery.broadcast.redis.Bus)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots } {
    if seat.number() == 0 {
        // One thread reads Redis: ask the crew for one more than answers requests.
        artery.broadcast.redis.follow(bus, { => seat.closing() }, { => seat.wake() })
    } else {
        // as before: `Publishing.At(seat)`, `Outlet.At(seat)`, your layers, `seat.attend_live()`
    }
}
```

and around `serve_live_many`, where `Broadcast.Memory` was:

```blood
let bus = artery.broadcast.redis.Bus.new(settings, artery.broadcast.Config {}, artery.broadcast.redis.Options {})
// provide { tls.Unaudited, artery.broadcast.redis.Broadcast.Redis(bus), .. } { serve_live_many(..) }
bus.close()
```

[`examples/live`](../../examples/live) does this when `REDIS_URL` is set.

## In a new app

`artery new shop --redis` wires all of this, and `make:notification` and `make:graphql` keep it:
see [artery.cli](../artery-cli).

## How

One Redis stream, `<prefix>events`, holds every topic, so there is one order and every process
has it. Each process keeps the hub `artery.broadcast` already has, fed from the stream, and
serves listeners and replay from memory. A process that starts reads what the stream holds.
Ids come from Redis and are never below its clock, so they keep growing after it lost its data.

`Options.keep` (10 000) is about how many events the stream keeps, of all topics together. Its
size in Redis is up to that times `Config.max_data` (64 KiB); lower one if you send much.

## What can be lost

| When | What happens |
| --- | --- |
| Redis cannot be reached | `publish` answers 0. **The event goes nowhere**: keep it, or say so to the caller. `Bus.unsent()` counts them |
| Redis did not answer in time | `publish` answers 0, **and the event may still arrive** |
| An app is killed | its listeners reconnect elsewhere and are sent what they missed |
| Redis restarts with nothing on disk | what it held is gone. Listeners are dropped, come back and are told of a gap |
| Redis restarts with `appendfsync always` | nothing |
| AOF `everysec`, or a failover | up to what had not been written or copied; listeners are told of a gap when a process sees one. One that no process had read is lost without a word |
| A process falls behind what `keep` holds | it drops its listeners; they come back and are told of a gap |
| A listener is away longer than the buffers | a gap: 100 events or 256 KiB for each topic (`artery.broadcast.Config`), and what `keep` holds for a process that started since |

A gap is the `artery:gap` event, or `{"op":"gap"}` on a socket: fetch the state again.
A listener that reconnects to a process a few milliseconds behind the one it left can be told of
a gap that is not there.

## Also

- While Redis hangs, `publish` waits `timeout_ms` once, then fails at once for `cooldown_ms`.
  A client publishing over a socket, and `Sockets.message`, run on the server's loop: that wait
  holds every connection. Give the `Bus` settings with a shorter timeout if that matters.
- `listeners(topic)` counts those of this process, and so does `artery.broadcast.Topics`, which
  the layer also provides for a program that looks for whom to tell (such as
  `artery.notify.sql.watch`).
- `Bus.reading()` is false while `follow` cannot read, and `Bus.gaps()` counts gaps. The layer
  publishes no diagnostics events of its own.
- Maxmemory: use `noeviction`; an evicted stream is every event gone.
- Only `serve_live_many` was tried.

A publish took 31 µs on one machine. From a request on one process to a listener on another:
median 2 to 4 ms in the proof.

## Tests

```sh
blood test packages/artery-broadcast-redis      # REDIS_URL adds the run against a server
python3 examples/live/proof.py ./live 56391 /tmp/empty
```

The proof starts its own Redis and three or four processes: order, replay, `kill -9` of the
app, a Redis that hangs, is killed, comes back empty or from disk, and a process left behind.

## Module layout

Package `artery-broadcast-redis` (implementation in `bus.blood`, `follow.blood`; tests in `redis_tests.blood`).
