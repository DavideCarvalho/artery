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

It has no live streams or sockets.

## Public API

| Name | What it is |
| --- | --- |
| `Site` | The service your layer implements: `answer(request) -> response` |
| `serve(port, options, ready)` | Serves until Ctrl+C or SIGTERM, then finishes open requests. `ready` gets the port in use |
| `Options` | `public` (all interfaces, default off), `max_body` (1 MiB), `read_ms`, `drain_ms` |
| `serve_until(port, options, ready, stop)` | `serve` for a program that watches its own signals: stops when `stop()` answers true, asked every 50 ms |
| `context_of(request, seed)` | The context for `artery.context.Scope.With`: continues the caller's trace, or starts one |
| `serve_live(port, options, realtime, ready)` | `serve`, plus event streams and sockets |
| `Realtime`, `Sockets`, `Peer`, `start_id()` | Its settings and the app's side of sockets |
| `Bridge` | The layer that connects a `Site` to Blood's `http.App`, for a server or test kit of your own |

## Behaviour

- It listens only on this machine unless `public` is set.
- One request is answered at a time. A slow answer holds up the others.
- Form bodies are parsed into `input`. Any other text body, JSON included, is in
  `raw`. A body that is not UTF-8 is answered 415, and one over `max_body` 413.
- The server sets the length, date and connection headers itself and ignores yours.
  A header value with a line break is dropped, so it cannot add another header.
- `HttpRequest.ip` is empty, because the client address is not available here. Do
  not key a rate limit on it. `ips` still reads `x-forwarded-for`, which any client
  can write unless a proxy you trust sets it.

## Deliberately left out

TLS, HTTP/2, other streaming responses, file uploads and answering in parallel. Put a
proxy in front to serve the internet.

## Tests

```sh
blood test packages/artery-server
examples/config-server/try.sh   # a real server over HTTP
examples/live/try.sh            # streams and sockets, with curl and Node
```

## Module layout

Package `artery-server` (implementation in `gateway.blood`, `live.blood`, `server.blood`, `until.blood`; tests in `live_tests.blood`, `server_tests.blood`).
