Sends what Telescope sees to an OpenTelemetry collector, and so to Grafana, Datadog, Honeycomb
and the others: OTLP over HTTP with JSON, to `/v1/traces`, `/v1/metrics` and `/v1/logs`. It uses the network, so it is not part of `artery-all` and needs its own line:

```blood
Dep { name: "artery.telescope.otlp", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
```

`.Env` is for `Config.from_env`, and `.Stdio` for one line on standard error when something was not
delivered. An app that has `artery.server` needs no other grant; `blood pkg lock` prints any that
is missing.

## A whole program

```blood
namespace otlpmin

pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks } {
        // OTEL_EXPORTER_OTLP_ENDPOINT and friends. Without them nothing is sent.
        let otel = artery.telescope.otlp.Exporter.new(artery.telescope.otlp.Config.from_env())
        defer otel.release()
        artery.telescope.otlp.run(otel, { => listen(otel) })
        0
    }
}

fn listen(otel: artery.telescope.otlp.Exporter) needs { tls.Tls, std.sys.Host, std.tasks.Tasks } {
    try {
        artery.server.serve_many(3333, artery.server.Options {}, artery.server.Crew {}, { _ => () }, { seat => work(seat, otel) })?
    } catch {
        _ => std.sys.Stdio.eprintln("the server could not run")
    }
}

/// One thread of the server.
fn work(seat: artery.server.Seat, otel: artery.telescope.otlp.Exporter) needs { std.sys.Clock } {
    provide { artery.diagnostics.Events.Silent, artery.telescope.otlp.Collect(otel.share()) } {
        provide { Hello } {
            provide { artery.telescope.otlp.Requests } { seat.attend() }
        }
    }
}

layer Hello: artery.server.Site {
    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        artery.http.HttpResponse.new().text("hello ${request.pathname()}")
    }
}
```

Its dependencies are `artery.diagnostics`, `artery.http`, `artery.server` and this package.

## In an app made by `artery new`

It is wired since 0.21: set `OTEL_EXPORTER_OTLP_ENDPOINT`. Without it, nothing is kept or sent, and
no thread is started.

```sh
docker run --rm -p 127.0.0.1:3000:3000 -p 127.0.0.1:4318:4318 grafana/otel-lgtm
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 artery dev
```

The name is the app's, or `OTEL_SERVICE_NAME`. The other settings are in `tracing()` of
`running.blood`.

## In an app made before 0.21

Four places. Each thread function also takes `otel: artery.telescope.otlp.Exporter`.

1. `main`: make the exporter, and run the server and the workers inside `run`:

   ```blood
   artery.telescope.otlp.run(otel, { =>
       if config.workers == 0 {
           listen(app, otel, hashing, config, failed)
       } else {
           listen_and_work(app, otel, hashing, config, failed)?
       }
   })
   ```

   No `?` after `run`: a failure inside the block leaves `main` by itself. For `starter work`:
   `artery.telescope.otlp.run(otel, { => work_only(app, otel, config)? })`.
2. `server.blood`: `Collect` outside the app's layers, `Requests` around the server.

   ```blood
   provide { artery.telescope.otlp.Collect(otel.share()) } {
       // ... App.Over, logins and Site as before ...
       provide { artery.telescope.otlp.Requests } { seat.attend_live() }
   }
   ```
3. Calls to other services, after the client:

   ```blood
   provide { tls.Unaudited, http.DnsLookup, http.ClientFetch(config), artery.telescope.otlp.Calls(artery.telescope.otlp.Current.here()) } { .. }
   ```
4. `workers.blood`: the same `Collect`, and each job inside `job`:

   ```blood
   seat.work({ mut claim =>
       artery.telescope.otlp.job(mut claim, { mut c => run_watched(mut c) })
       report(claim)
   })

   /// Around the job only, or the queue's own polling is reported too.
   fn run_watched(mut claim: artery.queue.Claim)
       needs { sql.Db, artery.mail.Mailer, std.sys.Clock, artery.diagnostics.Events } {
       provide { artery.orm.Watched } { run_job(mut claim) }
   }
   ```

## What is sent

| What happened | Sent as |
|---|---|
| A request | a server span `GET /notes/:id`: method, status, scheme, route pattern |
| A query (`artery.orm.Watched`) | a child client span: the statement without its values, its duration |
| An outgoing call (`Calls`) | a child client span: method, host, port, status |
| Several calls at once (`execute_all`) | one span, `HTTP batch`: nobody tells when each one ended |
| A job (`job`) | a span of its own, `job send_email` |
| Any other event of a request or job | a span event, such as `artery.cache.hit` |
| Any other event | a log record |
| Each request | the histogram `http.server.request.duration`, by method, status and route |

Mail, cache, locks and the queue say what happened but not how long it took, so they are events
and logs, not spans. Mail that goes through the queue shows as its job.

`artery.otlp.dropped` counts the spans and log records that never arrived.

## Traces

A `traceparent` from outside is continued, and its sampled flag is kept. A trace started here
is sent with the chance `sample` (all by default), decided by its id. Metrics count every
request. So whoever can reach the app can have its requests sent, or not: let the proxy in front
drop the header when that matters. `Requests` puts the `traceparent` of its span on the request it hands on, so
`artery.server.context_of` and Telescope have the same trace id, and
`context.to_traceparent_header` continues it. `Calls` puts the header on each call, unless the call
has one of another trace. So two apps that both have this, one calling the other with
`artery.client`, show as one tree.

A job starts a trace of its own: the queue does not carry the one that pushed it.

## What never leaves

- Telescope's mask applies first, then `redact`.
- Of the text in an event, only these fields are sent: `method`, `table`, `queue`, `algorithm`,
  `why`, `kind`, `operation`, `driver`, `provider`, `name` for jobs and flags, and `api`, `action` and `route` for calls. Cache and
  lock keys, topics and owners stay. Add your own with `fields`. Numbers and yes/no are sent,
  but no `user_id`: `fields: ["user_id"]` sends it.
- Statements go with every value as `?`, comments removed. Of a query's error only the name.
- No path, query string, header, cookie or body. A request has its route pattern, a call its
  host and port. So server spans have no `url.path`, which OpenTelemetry asks for.
- The collector's headers are never printed.

## Never in the way

Requests only put what they saw in a queue; one thread sends it. At most `max_queue` spans and
as many logs wait, and what comes then is dropped. A call is retried on 429, 502, 503, 504 and when
the collector cannot be reached, after `Retry-After` or twice the wait before; any other status
drops the batch. A batch is dropped after `give_up_ms`. When the program stops, a call under
way may take `timeout_ms` (5 s) more and the rest `flush_ms` (3 s); what is left is counted
and said in one line.

## Settings

`Config.from_env` reads `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` and
`OTEL_SERVICE_NAME`. No other `OTEL_` variable is read. The rest are fields of `Config`:

| Field | Default | |
|---|---|---|
| `service_version` | `""` | |
| `sample` | 1.0 | part of the traces started here |
| `database` | `""` | `db.system.name`: `sqlite`, `postgresql`, `mysql`, `mariadb` |
| `logs`, `metrics` | on | |
| `skip` | `/health`, `/telescope`, `/__artery/` | not traced or counted |
| `redact`, `fields` | none | |
| `max_queue`, `max_batch` | 2048, 512 | |
| `max_series` | 1000 | further ones are counted together |
| `interval_ms`, `metrics_ms` | 5 s, 60 s | |
| `timeout_ms`, `flush_ms` | 5 s, 3 s | |
| `retry_ms`, `max_retry_ms`, `give_up_ms` | 1 s, 30 s, 60 s | |

## Limits

- `run` is for a program that stops on Ctrl+C or SIGTERM, as `serve_many` and the workers do.
  It holds those signals so that its thread does not take them.
- `Requests` copies each request to add the header, its body too.
- A query is seen where `artery.orm.Watched` is provided. In an `artery new` app that is the
  app's routes and not the session checks before them.
- A span keeps 128 child spans and 128 events; the rest are counted.
- No gRPC, no protobuf, no compression.

## Test

```sh
blood test packages/artery-telescope-otlp
```

## Module layout

Package `artery-telescope-otlp` (implementation in `client.blood`, `collect.blood`, `config.blood`, `encode.blood`, `exporter.blood`, `layers.blood`, `sender.blood`, `sql.blood`; tests in `otlp_tests.blood`).
