# artery.telescope.ui

What Telescope recorded, on a page at `/telescope`: requests newest first, what failed, the
slowest routes, and each request as a timeline with the queries and events inside it.

It is one page with its style, script and fonts inside. It loads nothing from elsewhere and
there is no build step.

## Use

Wrap what your `Site` answers in `watch`. It answers `/telescope` itself and records every other
request (method, path, status, duration and trace id) as one `request` entry.

```blood
namespace hello

layer Hello: artery.server.Site needs { std.sys.Clock, artery.telescope.Recorder, artery.diagnostics.Events } {
    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        let context = artery.server.context_of(request, std.sys.Clock.now())
        let trace_id = context.trace_id.clone()
        artery.telescope.ui.watch(request, trace_id, artery.telescope.ui.Config { access: .Local }) { =>
            respond(context)
        }
    }
}

/// Everything recorded in here carries the trace id of the request.
fn respond(context: artery.context.Context) -> artery.http.HttpResponse needs { artery.diagnostics.Events } {
    provide { artery.context.Scope.With(context.clone()) } {
        artery.http.HttpResponse.new().ok("hello")
    }
}

pub fn main() -> u8 needs { std.sys.Host } {
    provide { artery.diagnostics.Events.Silent } {
        provide { artery.app.App.Standalone(artery.app.AppConfig {}), Hello } {
            try {
                artery.server.serve(3333, artery.server.Options {}, { _ => () })?
                0
            } catch {
                std.sys.IoError { .. } => 1
            }
        }
    }
}
```

Open http://127.0.0.1:3333/telescope.

`artery.app.App` records what the modules publish. Without it, provide
`artery.telescope.Recorder.Memory` instead. Under `serve_many`, give each thread an
`App.Over(state)` so that all threads share one recording.

A layer that needs services of its own cannot be provided inside the closure: put the `provide`
in a named function and call that, as `respond` does above.

## Jobs

`watch_jobs` is `watch` with a **Jobs** tab: what waits, runs and was given up, with each error,
and buttons to try a failed job again or delete it. This package does not depend on the queue's
database package; you pass it a function:

```blood
artery.telescope.ui.watch_jobs(request, context.trace_id, config, { action => artery.queue.sql.board(action) }) { =>
    respond(context)
}
```

That needs `artery.queue.sql` and its `sql.Db` where the request is answered. The function answers
`.None` when the queue cannot be read, and the dashboard then answers 503.

- Whoever may see the dashboard may use the buttons.
- A job's data is never shown. Its name and error are, so keep secrets out of errors.
- At most 100 jobs of each state are listed, the newest failures first.
- A change needs a `POST` with the header `x-telescope`, which a form of another site cannot
  send and a script of another site may not. A request a browser marks as coming from another
  site, or another host of the same site, is refused (`Sec-Fetch-Site`, else `Origin`).

## Other apps

One dashboard can show several apps. `watch_fleet` (and `watch_fleet_jobs`, with the Jobs tab)
takes one more closure, which answers for the others. This package still uses no network:
[`artery.telescope.fleet`](../artery-telescope-fleet) is what answers.

```blood
artery.telescope.ui.watch_fleet(request, trace, config, { question => fleet.answer(question) }) { => .. }
```

With more than one app the header has a picker, the choice is in the address (`?app=`), and a
trace shows the rows of every app that saw it, each with its app. Another app can only be read.
Whoever `access` lets in sees every app.

## Who may see it

`Config.access` has no default, and is decided for each request.

| Access | Who gets in |
| --- | --- |
| `.Denied` | Nobody. Every `/telescope` address answers 404 |
| `.Local` | Development on this machine only, see below. Others get 403 |
| `.Password("...")` | Who gives it to the browser (HTTP Basic, any user name). Under 12 bytes lets nobody in |
| `.Allowed`, `Access.when(yes)` | Whom your code decided, for instance from your sign-in |

To decide only for the dashboard's own requests, ask `artery.telescope.ui.owns(request)` first:

```blood
let access = artery.telescope.ui.Access.when(artery.telescope.ui.owns(request) && is_admin(request))
```

**`.Local` and proxies.** `artery.server` does not tell a site the caller's address. `.Local`
can only check that the request names `localhost`, `127.0.0.1` or `[::1]` and has no header
that a proxy adds (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`, `Via` and the like). So:

- A proxy that rewrites `Host` and adds no such header lets **the whole internet** in. nginx
  with a bare `proxy_pass http://127.0.0.1:3333;` does exactly that.
- With `Options { public: true }` anybody can send `Host: localhost`.

Use `.Local` only on a server that listens on this machine only, with nothing in front of it.
Everywhere else use a password or your own sign-in, behind TLS. Wrong passwords are not rate
limited, so use a long random one.

## Settings

| Field | Default | What it does |
| --- | --- | --- |
| `access` | none | Who may see it |
| `clear` | `false` | A button that forgets everything recorded. Without it the dashboard only reads |
| `slow_ms` | `500` | A request this long is shown as slow |
| `skip` | none | Paths starting with one of these are not recorded, such as `/health` |

## What is recorded about a request

Method, path, status, duration, trace id, and the `Host`, `User-Agent`, `Content-Type`,
`Content-Length` and `X-Request-Id` headers.

- The query string, other headers and both bodies are not recorded.
- A part of the path that looks like a token (long, with upper case, lower case and digits, or
  long hexadecimal, or a JSON web token) becomes `[REDACTED]`. This is a guess. A secret that
  is short or looks like words is kept: do not put secrets in paths.
- Requests for the dashboard are not recorded.
- With `AppConfig { telescope_entries: 0 }` nothing is recorded.
- A request whose handler traps is not recorded: the process is gone.

Telescope keeps the newest 1,000 entries by default, and each request makes several. Raise
`AppConfig.telescope_entries` to look further back. Everything is in memory and is lost on
restart. With several processes, each has its own.

## On the page

- Counts of requests, 5xx, 4xx and the 95th percentile. Click one to filter.
- Pulse: the last 160 requests, taller is slower.
- Slowest routes by p95. A route is the router's pattern (`/posts/:slug`); without a router,
  numbers and UUIDs in the path are counted as `:id`.
- Failures, one line for each request, with the exception or event that says why.
- The list: by type, failed, slow, search, tag or trace. It refreshes every two seconds, or
  every five when there are more than 3,000 entries.
- An entry: its trace as a timeline and its payload. An event with no time of its own is shown
  without a position. The address bar keeps the filters and the open entry, to send to a
  colleague.
- Keys: `j` `k` move, `Enter` opens, `Esc` closes, `/` searches, `f` failed, `s` slow, `1`–`5`
  type, `p` pauses, `t` changes the theme, `?` lists them.

When the server stops answering the page says so and keeps what it last read.

## The JSON

All under `/telescope/api`, with the same access as the page.

| Address | Answer |
| --- | --- |
| `GET summary` | The counts, routes, failures and last requests |
| `GET entries?type=&tag=&q=&trace=&only=&limit=` | `{rows, more}`, newest first. `only` is `failed`, `slow`, `4xx` or `5xx`. At most 1,000 rows |
| `GET entry?id=` | One entry with its payload, 404 once it made room for newer ones |
| `GET trace?id=` | `{rows, cut}`: the request first, at most 500 rows. When other apps were asked it has `silent` too, and rows are in the order of their times if another app saw the trace |
| `POST clear` | Needs `clear: true`, and as the two below the header `x-telescope: 1` and a `Sec-Fetch-Site`, or else an `Origin`, of this host |
| `GET jobs` | With `watch_jobs`: the counts and the jobs, 503 when the queue does not answer |
| `GET apps` | `{here, apps}`: the other apps, empty without `watch_fleet` |
| `POST jobs/retry?id=`, `POST jobs/delete?id=` | With `watch_jobs`. 404 unless that job is in the failed list |

## Public API

```blood
pub const PATH: str = "/telescope"
pub enum Access { Denied, Local, Allowed, Password(str) }
pub fn Access.when(yes: bool) -> Access
pub struct Config { pub access: Access, pub clear: bool = false, pub slow_ms: u64 = 500, pub skip: Vec<str> = [] }
pub fn owns(request: artery.http.HttpRequest) -> bool
pub fn watch(request: artery.http.HttpRequest, trace_id: str, config: Config, answer: () -> artery.http.HttpResponse) -> artery.http.HttpResponse
    needs { artery.telescope.Recorder, std.sys.Clock }
pub fn serve(request: artery.http.HttpRequest, config: Config) -> artery.http.HttpResponse
    needs { artery.telescope.Recorder, std.sys.Clock }
```

`watch_jobs` and `serve_jobs` are the same with one more parameter before the last, `jobs:
artery.queue.BoardAction -> Option<artery.queue.Board>`.

`summary`, `entries` and `entry` take `app=` for another app: 404 for an unknown one, 502 when it
does not answer.

```blood
pub const INGEST_PATH: str = "/_telescope/v1/ingest"
pub fn watch_fleet(request, trace_id, config, fleet: FleetQuestion -> FleetAnswer, answer) -> artery.http.HttpResponse
pub fn watch_fleet_jobs(request, trace_id, config, jobs, fleet: FleetQuestion -> FleetAnswer, answer) -> artery.http.HttpResponse
pub enum FleetQuestion { Apps, Held, Ask, Trace, Ingest, Reader }
pub enum FleetAnswer { Nothing, Apps, Held, Told, Trace, Ingested, Reader }
```

`serve` answers the dashboard without recording anything, for an app that records requests its
own way. It is not a controller: the dashboard has to answer before the router
so that its own requests publish no events and are not recorded.

## Fonts

The page carries Anton (The Anton Project Authors) and IBM Plex Mono (IBM Corp.), both under the
[SIL Open Font License 1.1](https://openfontlicense.org).

## Tests

```sh
blood test packages/artery-telescope-ui
```
