One Telescope dashboard for several apps. On its own an app shows what it recorded itself, and
needs none of this (standalone). This package adds two ways of seeing the others:

- **Control plane**: apps send what they record to one central app, which shows all of them.
- **Federated**: each app keeps its own entries, and a dashboard reads the others' when somebody
  looks at them.

An app can be the central one, read others too, and send to a further one. Its own entries are
always there. Nothing is on until it is set.

| Mode | Where the entries live | What it needs | When another app is down |
| --- | --- | --- | --- |
| Standalone | Each app's memory, shown by its own `/telescope` | Nothing | Not affected |
| Control plane | A copy of each app's entries in the central app's memory | On each app, the central address and a token. On the central app, the list of apps and tokens | The central app down: senders keep what waits, up to `max_queue`, and drop the oldest. A sender down: what it sent is still shown |
| Federated | Only in each app's memory | On each app read, a read token. On the app that reads, its address and that token | The app says "not answering". Its part of a trace is missing and the page says so. The rest works |

```blood
Dep { name: "artery.telescope.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
```

It uses the network, so it is not part of `artery-all` and needs its own line.

## A whole program

The same program is the central app, a sender or a readable app, by its environment.

```blood
namespace fleetmin

pub fn main() -> u8 {
    let app = artery.app.AppState.new(artery.app.AppConfig {})
    defer app.release()
    provide { tls.Unaudited, std.sys.Host, std.tasks.PoolTasks } {
        // Without its variables nothing is sent, taken or read.
        let fleet = artery.telescope.fleet.Fleet.new(artery.telescope.fleet.Config.from_env())
        defer fleet.release()
        artery.telescope.fleet.run(fleet, app.recording()) { => listen(app, fleet) }
        0
    }
}

fn listen(app: artery.app.AppState, fleet: artery.telescope.fleet.Fleet) needs { tls.Tls, std.sys.Host, std.tasks.Tasks } {
    try {
        artery.server.serve_many(3333, artery.server.Options {}, artery.server.Crew {}, { _ => () }, { seat => work(seat, app, fleet) })?
    } catch {
        _ => std.sys.Stdio.eprintln("the server could not run")
    }
}

/// One thread of the server.
fn work(seat: artery.server.Seat, app: artery.app.AppState, fleet: artery.telescope.fleet.Fleet)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.TlsRoots, std.sys.Clock, std.sys.Random } {
    provide { artery.diagnostics.Events.Silent, artery.server.Outlet.At(seat) } {
        provide { artery.app.App.Over(app) } {
            provide { Hello(fleet) } { seat.attend() }
        }
    }
}

layer Hello(fleet: artery.telescope.fleet.Fleet): artery.server.Site
    needs { artery.telescope.Recorder, std.sys.Clock } {
    fn answer(request: artery.http.HttpRequest) -> artery.http.HttpResponse {
        let context = artery.server.context_of(request, std.sys.Clock.now())
        let dashboard = artery.telescope.ui.Config { access: .Local }
        artery.telescope.ui.watch_fleet(request, context.trace_id, dashboard, { question => fleet.answer(question) }) { =>
            artery.http.HttpResponse.new().text("hello")
        }
    }
}
```

With a Jobs tab, use `watch_fleet_jobs`, which also takes the closure `watch_jobs` takes. Workers
that run alone (`starter work`) go inside `run` the same way, so that their jobs are sent.

## Settings

`Config.from_env()` reads these. In code, set the fields of `Config`.

| Variable | Field | What it is |
| --- | --- | --- |
| `TELESCOPE_NAME` | `name` | What the dashboard calls this app |
| `TELESCOPE_CENTRAL_URL` | `central` | Sender: the central app's address |
| `TELESCOPE_TOKEN` | `token` | Sender: the token the central app knows this app by |
| `TELESCOPE_APP` | `app` | Sender, optional: this app's key, for the central app's access log |
| `TELESCOPE_APPS` | `apps` | Central: who may send, `billing=TOKEN,shop=TOKEN\|OLDTOKEN` |
| `TELESCOPE_PEERS` | `peers` | Apps read live, `key\|Label\|https://address\|TOKEN`, several apart by `;` |
| `TELESCOPE_READ_TOKEN` | `read_token` | Lets another app's dashboard read this one |
| `TELESCOPE_PRIVATE` | `private` | `true` allows plain `http` to another machine |

A token is 32 to 512 bytes without spaces (`head -c 32 /dev/urandom | base64`). A key is 1 to 64 of
`A-Z a-z 0-9 _ . -`. An address must be `https` unless it is this machine (`localhost`,
`127.0.0.1`, `[::1]`) or `private` is set. A setting that cannot be used is left out and printed
once by `run`, without its token or address. `Fleet.problems` returns the same lines.

To change a sender's token, set `new|old` on the central app, change the sender, then remove `old`.

The other limits, set in code: `max_entries_per_app` (1000), `max_queue` (2000), `max_batch`
(100), `interval_ms` (1000), `timeout_ms` (5000), `retry_ms` (1000), `max_retry_ms` (30000),
`flush_ms` (2000), `read_timeout_ms` (2000).

## Who may see and who may call

Whoever the dashboard's `access` lets in sees **every** app in it.

- `POST /_telescope/v1/ingest` exists only when `apps` is set. The token alone says which app is
  sending. What the body says about it is ignored.
- The read token opens `GET /telescope/api/summary`, `entries`, `entry` and `trace`, with this
  app's entries only. It opens no `POST`, no page, no jobs and no `clear`.
- A missing or unknown token gets 401. A token of the wrong kind gets 403.
- Another app is read only on the dashboard: no clear and no job buttons.

## Traces across apps

Opening an entry shows its trace with the entries of every app that has the same trace id, each
row with its app. Pass `traceparent` on when one app calls another (`artery.context`, or
`artery.telescope.otlp.Calls`).

Rows are ordered by each app's own clock. Clocks differ between machines, so a row can look
earlier or later than it was, or have no bar. A central app replaces a time more than five minutes
ahead of its own with the time it arrived.

## How sending works

Requests only record in their own Telescope, as they always did. One thread reads what is new
once a second, up to 1000 entries at a time, and sends it in batches. Under heavy load most
entries are replaced before they are read: they are counted as dropped, not sent. A batch nobody
took is sent again, twice as long apart each time, and only kept once however often it arrives.
At a stop it has `flush_ms` to send what waits.

Entries are masked by the sender's Telescope before they leave. The central app does not trust
that and bounds everything again: 1 MB and 500 entries a batch, 64 KB of content an entry, 64
levels of JSON. Content over 32 KB is sent as `{"truncated":true}`.

## Limits

- Memory only. A restart of the central app forgets what was sent to it.
- The central app keeps `max_entries_per_app` entries of each app: at worst about 64 MB an app.
- `run` is needed to read other apps too: its threads make the calls. A request for the dashboard
  holds its server thread while it waits, for `read_timeout_ms` usually and at most twice that
  plus half a second. The app's other requests make no call and wait for nothing.
- An app that did not answer is not asked again for five seconds.
- No Jobs tab for another app. No view of all apps mixed in one list: pick one, or open a trace.
- One sender for each app. Copies of an app with the same token are shown as one.
- Other apps must run the same Artery version: an answer in another shape shows as not answering.

## Tests

```bash
blood test packages/artery-telescope-fleet
blood test packages/artery-telescope-ui
```

## Module layout

Package `artery-telescope-fleet` (implementation in `config.blood`, `fleet.blood`, `sender.blood`; tests in `fleet_tests.blood`, `sender_tests.blood`).
