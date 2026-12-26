The configuration of an app on a page at `/telescope/config`, and of the other apps it takes,
changed while they run. It lists the keys, puts, creates and unsets one, shows the history and
goes back to an older version. It looks like the Telescope dashboard and lets in the same callers.

It never asks for the values with their secrets: a secret has no value in any of its answers.

```blood
Dep { name: "artery.config.ui", caps: [.Clock] }
```

The questions are those of [`artery.config`](../artery-config), answered by
[`artery.config.sql`](../artery-config-sql) or by anything that answers the same.

## Wiring, for one app

Ask it before `artery.telescope.ui.watch`, where the store's database, randomness and events are
provided. `now` is the time to write down, such as `2026-12-26T12:00:00Z`.

```blood
namespace app

fn config_page(store: artery.config.sql.SqlStore, request: artery.http.HttpRequest, dashboard: artery.telescope.ui.Config, now: str) -> Option<artery.http.HttpResponse>
    needs { sql.Db, std.sys.Random, artery.diagnostics.Events } {
    artery.config.ui.answer(request, dashboard, [], { app, question =>
        let name: str = if app.is_empty() { "shop" } else { app.clone() }
        try store.answer_for(name, question, now)
    })
}
```

```blood
if config_page(store, request, dashboard, now) is .Some(page) { return page }
```

Link it from the dashboard:

```blood
artery.telescope.ui.Config {
    access: .Password(secret),
    pages: [artery.telescope.ui.Page { path: artery.config.ui.PATH, label: "Config" }],
}
```

## Wiring, for a hub

In the app that keeps the configuration of the others,
[`artery.config.fleet.board`](../artery-config-fleet) takes the place of the store, and
[`artery.follow.tell`](../artery-follow) tells an app after a change to what is kept here.

```blood
namespace app

fn change(store: artery.config.sql.SqlStore, fleet: artery.fleet.Fleet, app: str, question: artery.config.Question, now: str) -> artery.config.Answer
    needs { sql.Db, std.sys.Random, artery.broadcast.Broadcast, artery.diagnostics.Events } fails { artery.Failure } {
    let name: str = if app.is_empty() { "hub" } else { app.clone() }
    let answer = store.answer_for(name, question, now)?
    if answer is .Changed { version } { artery.follow.tell(fleet, name, version) }
    answer
}

fn hub_config_page(
    store: artery.config.sql.SqlStore,
    fleet: artery.fleet.Fleet,
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    now: str,
) -> Option<artery.http.HttpResponse>
    needs { sql.Db, std.sys.Random, artery.broadcast.Broadcast, artery.client.Calls, artery.diagnostics.Events } {
    artery.config.ui.answer(request, dashboard, apps, { app, question =>
        try artery.config.fleet.board(fleet, app, question, { key, asked => try change(store, fleet, key, asked, now) })
    })
}
```

## The function

```blood
pub const PATH: str = "/telescope/config"
pub fn answer(
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    ask: (str, artery.config.Question) -> Result<artery.config.Answer, artery.Failure>,
) -> Option<artery.http.HttpResponse>
```

`apps` are the other apps the page offers. `ask` gets the key of the app, `""` for this one. An
app that is not in `apps` is a 404 and never reaches `ask`. Another app is changed only when its
`acts` is true.

## Routes

| Route | Answers |
| --- | --- |
| `GET /telescope/config` | the page (`?key=` opens one key, `?tab=history` the history) |
| `GET api/apps` | the other apps |
| `GET api/places` | the environments and labels that have a version |
| `GET api/entries?environment=&label=` | the version and the keys |
| `GET api/history?environment=&label=` | the versions, newest first |
| `POST api/put` | `{environment, label, key, value, secret, description}`, `value` being JSON text; without `description` it stays |
| `POST api/unset` | `{environment, label, key}` |
| `POST api/rollback` | `{environment, label, version}` |

All take `?app=`. Without `environment` and `label` they are `production` and `main`. What a
change says is in the body, never in the address, which gets logged. A `POST` must come from the
page itself. A failure of `ask` keeps its status and message; `Broken` says nothing of why.

## Changes

| Change | What it does |
| --- | --- |
| Put | Makes a new version with that value. The same value again makes none. |
| Unset | Removes the key: apps use what is written in their code. |
| Go back | Makes a new version with what the old one had, secrets too. |

Every change from the page is recorded as made by `dashboard`: the dashboard does not tell who it
let in, and a name sent by the request is not taken.

A secret is never shown, not even its length. Its field starts empty, and empty it changes
nothing. A secret stays one unless its box is cleared, which needs a new value, and that value is
then seen by who opens the page.

## Limits

- Who may see the page may change every key of the app, and of the apps in `apps` whose `acts` is
  true. There are no per user rules.
- Who may see the page sees every value that is not marked secret.
- A value is at most 64 KB of JSON and nests at most 64 deep. A request body is at most 70 KB, so
  a long value with many quotes or new lines may be refused below 64 KB.
- A text that begins with `vault://` is kept as a reference, and the page does not show it.
- The description of a key is changed together with its value: that of a secret needs the secret
  typed again.
- The newest 100 versions are listed, without what each one changed.
- The page does not refresh by itself. Of two saves of one key, the last one wins.
- A key is a value or a group: `mail` is refused beside `mail.from`.
- "Other place" opens an environment or a label that has nothing yet. It is kept once it has a key.
- A text with Windows line ends is saved with plain ones if it is edited here.

## Tests

`blood test packages/artery-config-ui`: the routes with a made-up `ask`, which fails on the
question that reads secrets, and once over the real store with SQLite.

## Module layout

Package `artery-config-ui` (implementation in `page.blood`, `ui.blood`; tests in `ui_tests.blood`, `wired_tests.blood`).
