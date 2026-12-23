> **After 0.2.0.** On `main`, and in the next version.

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

## Public API

| Name | What it is |
| --- | --- |
| `Site` | The service your layer implements: `answer(request) -> response` |
| `serve(port, options, ready)` | Serves until Ctrl+C or SIGTERM, then finishes open requests. `ready` gets the port in use |
| `Options` | `public` (all interfaces, default off), `max_body` (1 MiB), `read_ms`, `drain_ms` |
| `context_of(request, seed)` | The context for `artery.context.Scope.With`: continues the caller's trace, or starts one |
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

TLS, HTTP/2, WebSockets, streaming, file uploads and answering in parallel. Put a
proxy in front to serve the internet.

## Tests

```sh
blood test packages/artery-server
examples/config-server/try.sh   # a real server over HTTP
```

## Module layout

Package `artery-server` (implementation in `server.blood`; tests in `server_tests.blood`).
