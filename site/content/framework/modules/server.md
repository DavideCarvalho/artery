## Which serve function

| | `serve` | `serve_until` | `serve_many` | `serve_many_until` | `serve_live` | `serve_live_many` |
| --- | --- | --- | --- | --- | --- | --- |
| Requests answered at once | 1 | 1 | `Crew.threads` | `Crew.threads` | 1 | `Crew.threads` |
| Answers in pieces (`artery.http.stream`) | at the end | at the end | as written | as written | at the end | as written |
| Stops on | Ctrl+C, SIGTERM | your `stop()` | Ctrl+C, SIGTERM | your `stop()` | Ctrl+C, SIGTERM | Ctrl+C, SIGTERM |
| Event streams and sockets of `artery.broadcast` | no | no | no | no | yes | yes |
| Layers are provided | once | once | once per thread | once per thread | once | once per thread, and once for sockets |
| Needs `std.tasks.PoolTasks` | no | no | yes | yes | no | yes |

`serve_live_many_until` is `serve_live_many` that also stops on your `stop()`.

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
        Dep { name: "artery.server", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-server" }, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.config.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-config-sql" }, caps: [.Clock, .Random] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["artery.server", "http"], source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Grant { via: ["artery.server", "http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["artery.server", "http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["artery.server", "http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
        Grant { via: ["artery.config.sql", "artery.encryption"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-encryption" }, caps: [.Random] }
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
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

`Crew`: `threads` (16), `waiting` (512), `stall_ms` (30 s).

### Controllers

Keep the routes of a `Site` in an `artery.http.RouteTable`, not in a `Router`:

```blood
layer Api: artery.server.Site needs { Users, artery.diagnostics.Events } {
    let routes: artery.http.RouteTable = routes()

    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        routes.dispatch_with(request) { ctx => Users.handle(ctx) ?? artery.not_found() }.response.clone()
    }
}

fn routes() -> artery.http.RouteTable {
    let made: Option<artery.http.RouteTable> = try artery.table([Users.endpoints()])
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
  waiting request whose connection breaks gives up its place and never reaches the site. A client
  that only closed its sending side may still be reading, so it is answered.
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

`serve_live` and `serve_live_many` serve the same `Site`, and keep the connections open
for responses made by `artery.sse.Stream` and `artery.websocket.Socket`. What is published with
`artery.broadcast.publish` reaches both.

```blood
let rules = artery.broadcast.Rules.new().subscribe("rooms/:room", .Public)
provide {
    artery.diagnostics.Events.Silent,
    artery.broadcast.Broadcast.Memory(artery.broadcast.Config { start_id: artery.server.start_id() }),
    artery.server.Sockets.Quiet,
    Shop,
} {
    artery.server.serve_live(3333, artery.server.Options {}, artery.server.Realtime.new(rules), { port =>
        std.sys.Stdio.eprintln("listening on $port")
    })?
}
```

`Shop` publishes by declaring `needs { artery.broadcast.Broadcast }`. To decide
`Access.Ask` topics or handle socket messages, provide a layer of your own of
`artery.server.Sockets` instead of `Sockets.Quiet`, which allows and answers nothing. `examples/live` is a
complete program.

`Realtime`: `rules`, `origins`, `socket` (`artery.websocket.Limits`), `max_sockets`
and `max_streams` (1000), `max_topics` (64), `stream_queue` (1 MiB),
`stream_write_ms` (10 s), `client_publish` (off).

- Under `serve_live` one thread does everything. A socket with input wakes the server at once; an idle
  one costs no work beyond a timer four times a second.
- A stream or socket that cannot keep up is disconnected. Nothing is buffered
  without limit, but the worst case is large: 1 MiB for each slow connection.
- On Ctrl+C or SIGTERM streams are closed and sockets get close code 1001. A socket
  that does not answer is cut after `Limits.close_ms`.
- Publishing happens while answering a request or a socket message. The server runs no
  timer or background job of its own that publishes.
- To wake on socket input, the server registers each socket with the reactor of
  Blood's `http` through `Reactor.watch_signal_fd`, the one public call that watches
  a descriptor. It is meant for signals: check this when upgrading Blood.

## Streams and sockets on many threads

`serve_live` answers one request at a time, so a slow one holds up every stream and socket.
`serve_live_many` answers requests on the threads of a `Crew`, as `serve_many` does, while the
calling thread keeps the streams and sockets.

```blood
namespace app

/// What one thread provides. A named function: layers cannot be provided in a closure.
fn attend(seat: artery.server.Seat) needs { artery.broadcast.Broadcast } {
    provide { artery.server.Publishing.At(seat), artery.server.Outlet.At(seat) } {
        provide { artery.diagnostics.Events.Silent, Shop } { seat.attend_live() }
    }
}

layer Shop: artery.server.Site needs { artery.broadcast.Broadcast, artery.diagnostics.Events } {
    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        if request.pathname() == "/events" {
            artery.sse.Stream.of(["news"]).response()
        } else if request.pathname() == "/ws" {
            artery.websocket.Socket.open().listen("news").response()
        } else {
            let id = artery.broadcast.publish("news", "", request.raw() ?? "")
            artery.http.HttpResponse.new().ok("$id")
        }
    }
}

pub fn main() -> u8 needs { std.sys.Host } {
    let live = artery.server.Realtime.new(artery.broadcast.Rules.new().subscribe("news", .Public))
    live.socket_paths = ["/ws"]
    provide {
        std.tasks.PoolTasks,
        artery.server.Sockets.Quiet,
        artery.diagnostics.Events.Silent,
        artery.broadcast.Broadcast.Memory(artery.broadcast.Config { start_id: artery.server.start_id() }),
        Shop,
    } {
        try {
            artery.server.serve_live_many(3333, artery.server.Options {}, live, artery.server.Crew {}, { port =>
                std.sys.Stdio.eprintln("listening on $port")
            }) { seat => attend(seat) }?
            0
        } catch {
            std.sys.IoError { .. } => 1
            artery.server.CrewError.Threads { .. } => 2
            artery.server.CrewError.Deserted => 3
        }
    }
}
```

Its `package.blood` (add the Git `source` of `artery.server` as under Install):

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.broadcast" }
        Dep { name: "artery.diagnostics" }
        Dep { name: "artery.http" }
        Dep { name: "artery.server", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "artery.sse" }
        Dep { name: "artery.websocket" }
    ]
}
```

It takes the grants of `http` listed under Install. `examples/live` is a complete program.

### The two sides

- **The threads** call `seat.attend_live()`, with `Publishing.At(seat)` and `Outlet.At(seat)`
  around the `Site`. They answer every request except a `GET` on a socket
  path.
- **The calling thread** upgrades sockets, on `Realtime.socket_paths` only, with the `Site`,
  `Sockets`, `Events` and `Broadcast` provided around `serve_live_many`. A `GET` on such a path
  is answered there, one at a time, so keep it quick; the threads answer other methods. If that
  `Site`
  declares `artery.http.Outlet`, provide `Outlet.Whole` for it.
- **Connections the app drives** (`artery.websocket.Turn`, as GraphQL subscriptions do) are
  opened by the calling thread; each message and event on them is answered by the threads, by
  half of them at most, in order for each connection. The `Site` of the threads must know the
  path too.
- A socket asked for on another path is answered 500, with a text that says to add the path.
  `socket_paths` are exact paths; a pattern such as `/ws/:room` makes the server fail at start.
- `seat.attend()` instead of `attend_live()` answers 500 to a request for a stream.
- `Sockets.allow` and `Sockets.message` run on the calling thread, for the streams the threads
  ask for too: the same rules are checked as under `serve_live`.
- The `Events` of the calling thread gets `denied`, `subscribed` and `dropped`. `Events` cannot
  be shared, so each thread provides its own for what its `Site` publishes.

### Publishing

- With `Publishing.At(seat)` around the `Site`, a publish wakes the server at once. Without it,
  or from a thread of your own, listeners get it within 50 ms.
- A new listener starts after the last event published when its `Site` answered. Those published
  while the stream is being opened are sent from the replay buffer. If more than
  `Config.replay` of them were published to a topic by then, it gets `artery:gap`.
- A listener with more than `Config.max_pending` (1000) events not yet taken by the server is
  dropped, however fast it reads. A request that publishes thousands of events in a row can do
  that to every listener: raise `max_pending`, or publish less at once.
- A replay (`Last-Event-ID`, or `after` on a socket) is not sent twice: what it holds is left
  out of the events that follow.

### Stopping and limits

Stopping, `Crew` limits and answers in pieces work as under `serve_many`; streams are closed and
sockets get close code 1001, as under `serve_live`. An open stream or socket takes no thread.
A request for a stream that a thread is still answering at that point gets `retry:` and `id:`
and is closed, so `EventSource` comes back and resumes.
The `stop` of `serve_live_many_until` runs on a thread of its own, so it may use only what is
safe to share.

A target that no route takes (see "Differences from `serve`") cannot open a stream: it is
answered 400.

## Static files

A `Folder` serves a directory under a path, with `serve` and `serve_many` alike. Hold it in
your `Site`, declare `needs { std.sys.Fs }`, and ask it before the router:

```blood
fn assets() -> artery.server.Folder {
    artery.server.Folder.at("/", "dist").immutable("assets/").fallback("index.html").except("/api")
}

// in the layer:   let files: artery.server.Folder = assets()
// in `answer`:    if files.answer(request) is .Some(found) { return found }
```

(The chain goes in a function: Blood 0.0.22 refuses it in a layer's `let`.) `answer` gives
`None` for another path, a method other than `GET` and `HEAD`, or a file that is not there, so
your router answers 404. `check()` fails when the folder is missing: call it at start.

- `Content-Type` from the extension, `nosniff`, `ETag` and `Last-Modified` with 304, one
  `Range` (206, or 416), `HEAD`.
- `Cache-Control` is `no-cache` unless `cache(value)` says otherwise. Below `immutable(under)`
  it is a year and `immutable`: only for names that hold a hash of their content.
- A directory serves its `index.html`, and `/docs` redirects to `/docs/`.
- `fallback(file)` answers browsers (`Accept: text/html`) asking for a page that is no file,
  for single-page apps. `except(prefix)` leaves paths such as `/api` alone.
- Not served: a name starting with `.`, anything reached through a symbolic link below the
  folder (the folder itself may be one), and what is not an ordinary file. A link that is
  swapped in while a request is read is caught through `/proc` on Linux; on a system without
  it, somebody who can write in the folder could race it.
- A file is read whole into memory, for `HEAD` too. One over `max_file` (32 MiB) answers 500;
  ranges of it within the limit are served.
- Nothing is compressed. A proxy in front can.

For CORS and security headers on these answers, pass them through
[`artery.web`](../artery-web/README.md).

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
| `Seat.closing(seat)` | Whether the server is over, for a thread that does something beside the requests and so is never told by them |
| `Outlet.At(seat)` | The `artery.http.Outlet` of a thread: pieces leave as they are written |
| `Folder.at(prefix, root)`, `immutable`, `cache`, `fallback`, `except`, `max_file`, `check`, `answer(request)` | Static files |
| `content_type_of(name)` | The type of a file by its extension |
| `context_of(request, seed)` | The context for `artery.context.Scope.With`: continues the caller's trace, or starts one |
| `serve_live(port, options, realtime, ready)` | `serve`, plus event streams and sockets |
| `serve_live_many(port, options, realtime, crew, ready, work)` | `serve_live` with a thread for each of `crew.threads` requests; `work(seat)` runs on each. Fails with `IoError` or `CrewError` |
| `serve_live_many_until(port, options, realtime, crew, ready, work, stop)` | The same, and stops when `stop()` answers true |
| `Seat.attend_live(seat)` | `attend` that can also open event streams |
| `Publishing.At(seat)` | The `Broadcast` of a thread: forwards, and wakes the server |
| `Realtime`, `Sockets`, `Peer`, `start_id()` | Its settings and the app's side of sockets. `Realtime.socket_paths` is used by `serve_live_many` |
| `Bridge` | The layer that connects a `Site` to Blood's `http.App`, for a server or test kit of your own |

## Behaviour

- It listens only on this machine unless `public` is set.
- `serve`, `serve_until` and `serve_live` answer one request at a time. A slow answer holds up
  the others. Use `serve_many` or `serve_live_many` for that.
- The fields of a form, urlencoded or multipart, are parsed into `input`. A body of UTF-8
  text, JSON included, is in `raw`; any other body is in `raw_bytes`, with `raw` empty.
  `body_bytes()` gives either. An urlencoded body that is not UTF-8 is answered 415, and any
  body over `max_body` 413. Raise `max_body` (1 MiB) for uploads; a request is held in memory.
- `HttpResponse.bytes` answers any bytes.
- The server sets the length, date and connection headers itself and ignores yours.
  A header value with a line break is dropped, so it cannot add another header.
- `HttpRequest.ip` is empty, because the client address is not available here. Do
  not key a rate limit on it. `ips` still reads `x-forwarded-for`, which any client
  can write unless a proxy you trust sets it.

## Deliberately left out

TLS and HTTP/2. Put a proxy in front to serve the internet. Bodies are not streamed: an upload
or a file is held whole in memory. Streams and sockets are written by one thread.

## Another database without a new start

`seat.attend_while({ => stays })` attends until `stays` is false, and leaves between two requests. The
thread may then attend again with something else provided. Requests that wait are taken by it or by
another thread. `seat.call_all()` has the threads with nothing to do ask `stays` again.
[artery.swap](../artery-swap/README.md) uses both to move an app to another database or Redis.

## Tests

```sh
blood test packages/artery-server
examples/config-server/try.sh   # a real server over HTTP
examples/live/try.sh            # streams and sockets, with curl and Node
```

## Connections the app drives

A socket with `driven: true`, or a stream with `driven: true`, speaks a protocol of the app's.
The server asks the `Site` again for each message, event and timer, with the request that opened
the connection and `HttpRequest.turn` set; the answer is an `artery.websocket.Told`.
`artery.graphql` uses it for subscriptions. The `Site` asked is the loop's, so under
`serve_live_many` the path must be in `Realtime.socket_paths`. No topic rule is asked for the
topics the app joins.

For a client that comes back, the app answers a `Told.resume` instead of a `join`: the server
sends a `resumed` turn that says where it goes on and whether there is a gap, then the missed
events. A driven stream does the same from `Last-Event-ID`, so its events should have the
`Turn.id` as their `id:`.

## Module layout

Package `artery-server` (implementation in `crew.blood`, `folder.blood`, `gateway.blood`, `held.blood`, `live.blood`, `live_many.blood`, `server.blood`, `turns.blood`, `until.blood`; tests in `bytes_tests.blood`, `crew_tests.blood`, `folder_tests.blood`, `live_many_tests.blood`, `live_tests.blood`, `server_tests.blood`).
