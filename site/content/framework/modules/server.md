## Which serve function

| | `serve` | `serve_until` | `serve_many` | `serve_many_until` | `serve_live` |
| --- | --- | --- | --- | --- | --- |
| Requests answered at once | 1 | 1 | `Crew.threads` | `Crew.threads` | 1 |
| Answers in pieces (`artery.http.stream`) | at the end | at the end | as written | as written | at the end |
| Stops on | Ctrl+C, SIGTERM | your `stop()` | Ctrl+C, SIGTERM | your `stop()` | Ctrl+C, SIGTERM |
| Event streams and sockets of `artery.broadcast` | no | no | no | no | yes |
| Layers are provided | once | once | once per thread | once per thread | once |
| Needs `std.tasks.PoolTasks` | no | no | yes | yes | no |

Start with `serve`. Use `serve_many` when an answer takes time (a model, a slow query, another
service) or has to arrive as it is written. For quick answers from memory `serve` handles more
requests a second, since handing a request to another thread has a cost.

## Install

It is not part of the `artery` package, so that programs without a server or a
database do not have to approve network and disk access. This `package.blood` adds
`artery.server` and `artery.config.sql` with SQLite. Remove what you do not need, then
run `blood pkg lock`:

```blood
Package {
    name: "app"
    deps: [
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "...", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.config.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "...", path: "packages/artery-config-sql" }, caps: [.Clock, .Random] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Stdio] }
    ]
    grants: [
        Grant { via: ["artery.server", "http"], caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["artery.server", "http", "schedule"], caps: [.Clock] }
        Grant { via: ["artery.server", "http", "tls"], caps: [.Fs] }
        Grant { via: ["artery.server", "http", "tls.io"], caps: [.Fs, .Net] }
        Grant { via: ["artery.config.sql", "artery.encryption"], caps: [.Random] }
        Grant { via: ["sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
    ]
}
```

## Usage

Write a layer that answers requests. It can hold a router and state, and use any
service:

```blood
layer Shop: artery.server.Site needs { std.sys.Clock, artery.diagnostics.Events } {
    let router: artery.http.Router = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        let context = artery.server.context_of(request, std.sys.Clock.now())
        let result = provide { artery.context.Scope.With(context) } {
            router.dispatch_with(request) { ctx => handle(ctx) }
        }
        result.response
    }
}

pub fn main() -> () needs { std.sys.Host } fails { std.sys.IoError } {
    provide { artery.diagnostics.Events.Silent, Shop } {
        artery.server.serve(3333, artery.server.Options {}, { port =>
            std.sys.Stdio.eprintln("listening on $port")
        })?
    }
}
```

`examples/config-server` in the repository is a complete program: a router, a token
check, config in SQLite and Telescope.

## Many requests at once

`serve_many` runs a worker function on each of `Crew.threads` threads. The function provides
that thread's layers, among them the `Site` and `artery.server.Outlet.At(seat)`, and calls
`seat.attend()`. It has to be a named function: layers cannot be provided in a closure that
runs in a thread.

```blood
/// State every thread sees is made once and passed in.
fn attend(seat: artery.server.Seat, served: std.sync.Mutex<u64>) {
    provide { artery.server.Outlet.At(seat) } {
        provide { Shop(served) } { seat.attend() }
    }
}

layer Shop(served: std.sync.Mutex<u64>): artery.server.Site needs { artery.http.Outlet } {
    fn answer(_request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        let number = served.with { mut n =>
            n += 1
            n
        }
        artery.http.stream(artery.http.HttpResponse.new()) { mut out =>
            for word in ["you ", "are ", "number "] {
                if !out.write(word) { break }
            }
            let _ = out.write("$number\n")
        }
    }
}

pub fn main() -> u8 needs { std.sys.Host } {
    let served = std.sync.Mutex.new(0u64)
    defer { let _ = served.into_inner() }
    provide { std.tasks.PoolTasks } {
        try {
            artery.server.serve_many(3333, artery.server.Options {}, artery.server.Crew {}, { port =>
                std.sys.Stdio.eprintln("listening on $port")
            }) { seat => attend(seat, served) }?
            0
        } catch {
            std.sys.IoError { .. } => 1
            artery.server.CrewError.Threads { .. } => 2
            artery.server.CrewError.Deserted => 3
        }
    }
}
```

`Crew`: `threads` (16), `waiting` (64), `stall_ms` (30 s).

### Controllers

Keep the routes of a `Site` in an `artery.http.RouteTable`, not in a `Router`:

```blood
layer Api: artery.server.Site needs { Users, artery.diagnostics.Events } {
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        routes.dispatch_with(request) { ctx => Users.handle(ctx) ?? artery.controller.not_found() }.response.clone()
    }
}

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try artery.controller.table([Users.endpoints()])
    // Two actions with one route: a mistake in the program.
    assert made.is_some()
    made ?? artery.http.RouteTable.new()
}
```

A `Router` holds functions, which Blood does not let cross threads. In a thread that also uses
`http.Client.Live`, as a model of `artery.ai` does, `blood build` then fails with "the worker
reaches a layer whose state `router` every thread would then read at once", although
`blood check` passes. Any other state of your layers must be data, or in a `std.sync.Mutex`.

### State

Each thread makes its own layers, so anything a layer keeps in itself exists once per thread: a
rate limit would allow `threads` times as much. Make shared state before `serve_many` and pass
it to the worker function.

| State | Shared as |
| --- | --- |
| Rate limits (`artery.limiter.MemoryStore`, `LimiterManager`), lockout counts, locks, sessions, breakers, and the other in-memory stores | `std.sync.Mutex<...>` |
| `artery.cache.Cache` | passed as it is |
| Telescope | `artery.telescope.RecorderState` with `Recorder.Over(state)` |
| `artery.app` | `artery.app.AppState` with `App.Over(state)` |
| A database | one connection per thread, or the database itself |

A layer borrows `RecorderState` and `AppState` from a parameter of the function that provides
it, as the worker function above does with `served`.

`Gateway.Memory`, `Broadcast.Memory`, `Events.Recorded`, `Model.Scripted`, `App.Standalone` and
`Recorder.Memory` make their state inside the layer and cannot share it. A payment gateway in
memory forgets, on one thread, the idempotency keys another one saw.

Closures passed to `serve_many`, `stop` included, run on other threads, so they can only use
services that are safe to share: `std.sys.Clock`, `std.sys.Stdio` and `std.sys.Fs` are,
`sql.Db` and `artery.durable.sql.Stop` are not. To open a database connection on each thread,
the worker function declares `needs { std.sys.Fs, std.sys.Clock }` and provides
`sql.sqlite.Open` itself, as `examples/orders` does.

**With SQLite, open the connections of the threads with `trusted: true`.** By default a connection
of `sql.sqlite` checks the whole file again after another connection wrote to it, so with many
threads each write costs as much as the database is large, in time and in memory. Open the file
once without it before `serve_many`, which checks it, and use `trusted` for the threads. It is for
a file that only your program writes, never for one that somebody sent you.

### Answers in pieces

`artery.http.stream` sends each piece at once. A layer that calls it declares
`needs { artery.http.Outlet }`; under `serve`, provide `artery.http.Outlet.Whole`.

- `write` waits while the client is behind: at most 64 KiB is held for it. A client that takes
  nothing for `stall_ms` counts as gone.
- `write` answers false once the client is gone. A handler that stops writing frees its thread.
- A cut answer (`Out.cut`, or a handler that returns without closing what it opened) closes the
  connection without the chunk that ends it.
- The connection closes after an answer in pieces.
- An HTTP/1.0 client gets the whole answer at the end, and 502 if it was cut: it could not tell
  a cut answer from a whole one.
- A HEAD request gets the headers, and `write` answers false at once.

### Load, leaving and stopping

- Past `threads` busy and `waiting` waiting, a request is answered 503 with `Retry-After: 1`. A
  waiting request whose client leaves gives up its place and never reaches the site.
- A client that closes its sending side while its request is being answered counts as gone and
  gets nothing. `serve` answers it. Browsers, `curl` and proxies do not do this.
- On a stop, no new request is read; open ones have `drain_ms`; then clients are cut, `write`
  answers false, and the function returns once every thread is done. A handler that blocks
  forever without writing blocks the stop. A second Ctrl+C then ends the process.
- A worker function that returns early leaves one thread fewer. When all have, the server stops
  and fails with `CrewError.Deserted`.
- A handler that traps ends the process, as under `serve`.

### Differences from `serve`

The site gets the same requests, and the answers are written by the same code, with these
exceptions:

- Targets that Blood's router will not give a catch-all route (`.` or `..` segments, a segment
  ending in a dot or a space such as `/a%20`, control bytes or a backslash in the path) reach
  the site, but the answer is chunked and closes the connection, and `artery.http.stream` sends
  it whole.
- `OPTIONS *` lists every method in `Allow`.
- A 204 carries no `Content-Type`, and headers may come in another order.

## Streams and sockets

`serve_live` serves the same `Site`, and keeps the connections open for responses
made by `artery.sse.Stream` and `artery.websocket.Socket`. What is published with
`artery.broadcast.publish` reaches both.

```blood
let rules = artery.broadcast.Rules.new().subscribe("rooms/:room", .Public)
provide {
    artery.diagnostics.Events.Silent,
    artery.broadcast.Broadcast.Memory(artery.broadcast.Config { start_id: artery.server.start_id() }),
    Shop,
} {
    artery.server.serve_live(3333, artery.server.Options {}, artery.server.Realtime.new(rules), { port =>
        std.sys.Stdio.eprintln("listening on $port")
    })?
}
```

`Shop` publishes by declaring `needs { artery.broadcast.Broadcast }`. To decide
`Access.Ask` topics or handle socket messages, provide a layer of
`artery.server.Sockets`; the default allows and answers nothing. `examples/live` is a
complete program.

`Realtime`: `rules`, `origins`, `socket` (`artery.websocket.Limits`), `max_sockets`
and `max_streams` (1000), `max_topics` (64), `stream_queue` (1 MiB),
`stream_write_ms` (10 s), `client_publish` (off).

- One thread does everything. A socket with input wakes the server at once; an idle
  one costs no work beyond a timer four times a second.
- A stream or socket that cannot keep up is disconnected. Nothing is buffered
  without limit, but the worst case is large: 1 MiB for each slow connection.
- On Ctrl+C or SIGTERM streams are closed and sockets get close code 1001. A socket
  that does not answer is cut after `Limits.close_ms`.
- Publishing happens while answering a request or a socket message. There is no
  timer or background job that can publish yet.
- To wake on socket input, the server registers each socket with the reactor of
  Blood's `http` through `Reactor.watch_signal_fd`, the one public call that watches
  a descriptor. It is meant for signals: check this when upgrading Blood.

## Sharing a process

`serve` watches Ctrl+C and SIGTERM itself, and a signal reaches only one watcher. A program that
also runs something else, such as the worker of `artery.durable.sql`, watches them in one place
and uses `serve_until`:

```blood
artery.server.serve_until(3333, artery.server.Options {}, { _ => () }, { => artery.durable.sql.Stop.requested() })?
```

It has no live streams or sockets. `serve_many_until` takes the same `stop`, which there runs
on a thread of its own: `examples/orders` shows how to connect it to `artery.durable.sql.Stop`.

## Public API

| Name | What it is |
| --- | --- |
| `Site` | The service your layer implements: `answer(request) -> response` |
| `serve(port, options, ready)` | Serves until Ctrl+C or SIGTERM, then finishes open requests. `ready` gets the port in use |
| `Options` | `public` (all interfaces, default off), `max_body` (1 MiB), `read_ms`, `drain_ms` |
| `serve_until(port, options, ready, stop)` | `serve` for a program that watches its own signals: stops when `stop()` answers true, asked every 50 ms |
| `serve_many(port, options, crew, ready, work)` | Serves with a thread for each of `crew.threads` requests; `work(seat)` runs on each. Fails with `IoError` or `CrewError` |
| `serve_many_until(port, options, crew, ready, work, stop)` | `serve_many` for a program that watches its own signals |
| `Crew`, `CrewError` | Its settings and refusals |
| `Seat`, `Seat.attend(seat)`, `Seat.number(seat)` | One thread's place; `attend` answers with the provided `Site` until the server stops |
| `Outlet.At(seat)` | The `artery.http.Outlet` of a thread: pieces leave as they are written |
| `context_of(request, seed)` | The context for `artery.context.Scope.With`: continues the caller's trace, or starts one |
| `serve_live(port, options, realtime, ready)` | `serve`, plus event streams and sockets |
| `Realtime`, `Sockets`, `Peer`, `start_id()` | Its settings and the app's side of sockets |
| `Bridge` | The layer that connects a `Site` to Blood's `http.App`, for a server or test kit of your own |

## Behaviour

- It listens only on this machine unless `public` is set.
- `serve`, `serve_until` and `serve_live` answer one request at a time. A slow answer holds up
  the others.
- Form bodies are parsed into `input`. Any other text body, JSON included, is in
  `raw`. A body that is not UTF-8 is answered 415, and one over `max_body` 413.
- The server sets the length, date and connection headers itself and ignores yours.
  A header value with a line break is dropped, so it cannot add another header.
- `HttpRequest.ip` is empty, because the client address is not available here. Do
  not key a rate limit on it. `ips` still reads `x-forwarded-for`, which any client
  can write unless a proxy you trust sets it.

## Deliberately left out

TLS, HTTP/2, file uploads, and live topic streams or sockets on more than one thread. Put a
proxy in front to serve the internet.

## Tests

```sh
blood test packages/artery-server
examples/config-server/try.sh   # a real server over HTTP
examples/live/try.sh            # streams and sockets, with curl and Node
```

## Module layout

Package `artery-server` (implementation in `crew.blood`, `gateway.blood`, `live.blood`, `server.blood`, `until.blood`; tests in `crew_tests.blood`, `live_tests.blood`, `server_tests.blood`).
