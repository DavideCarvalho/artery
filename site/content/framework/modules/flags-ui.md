The feature flags of an app on a page at `/telescope/flags`, turned on and off while it runs, and those
of the other apps it takes.

It changes who gets what, creates and removes a flag, tries one for a made-up person, shows the history
and goes back to an older version. It looks like the Telescope dashboard and lets in the same callers.

```blood
Dep { name: "artery.flags.ui", caps: [.Clock] }
```

The questions are those of [`artery.flags`](../artery-flags), answered by
[`artery.flags.sql`](../artery-flags-sql) or by anything that answers the same.

## Wiring, for one app

Ask it before `artery.telescope.ui.watch`, where the store's database and the events are provided.
`now_ms` is the time to write down.

```blood
namespace app

fn flags_page(store: artery.flags.sql.SqlStore, request: artery.http.HttpRequest, dashboard: artery.telescope.ui.Config, now_ms: u64) -> Option<artery.http.HttpResponse>
    needs { sql.Db, artery.diagnostics.Events } {
    artery.flags.ui.answer(request, dashboard, [], { app, question =>
        let name: str = if app.is_empty() { "shop" } else { app.clone() }
        try store.answer_for(name, question, now_ms)
    })
}
```

```blood
if flags_page(store, request, dashboard, now_ms) is .Some(page) { return page }
```

Link it from the dashboard:

```blood
artery.telescope.ui.Config {
    access: .Password(secret),
    pages: [artery.telescope.ui.Page { path: artery.flags.ui.PATH, label: "Flags" }],
}
```

## Wiring, for a hub

In the app that keeps the flags of the others,
[`artery.flags.fleet.board`](../artery-flags-fleet) takes the place of the store, and
[`artery.follow.tell`](../artery-follow) tells an app after a change to what is kept here.

```blood
namespace app

fn change_flags(store: artery.flags.sql.SqlStore, fleet: artery.fleet.Fleet, app: str, question: artery.flags.Question, now_ms: u64) -> artery.flags.Answer
    needs { sql.Db, artery.broadcast.Broadcast, artery.diagnostics.Events } fails { artery.Failure } {
    let name: str = if app.is_empty() { "hub" } else { app.clone() }
    let answer = store.answer_for(name, question, now_ms)?
    if answer is .Changed { number } { artery.follow.tell(fleet, name, number) }
    answer
}

fn hub_flags_page(
    store: artery.flags.sql.SqlStore,
    fleet: artery.fleet.Fleet,
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    now_ms: u64,
) -> Option<artery.http.HttpResponse>
    needs { sql.Db, artery.broadcast.Broadcast, artery.client.Calls, artery.diagnostics.Events } {
    artery.flags.ui.answer(request, dashboard, apps, { app, question =>
        try artery.flags.fleet.board(fleet, app, question, { key, asked => try change_flags(store, fleet, key, asked, now_ms) })
    })
}
```

## The function

```blood
pub const PATH: str = "/telescope/flags"
pub fn answer(
    request: artery.http.HttpRequest,
    dashboard: artery.telescope.ui.Config,
    apps: Vec<artery.apps.Shown>,
    ask: (str, artery.flags.Question) -> Result<artery.flags.Answer, artery.Failure>,
) -> Option<artery.http.HttpResponse>
```

`apps` are the other apps the page offers. `ask` gets the key of the app, `""` for this one. An
app that is not in `apps` is a 404 and never reaches `ask`. Another app is changed only when its
`acts` is true. It can always be read and tried.

## Routes

| Route | Answers |
| --- | --- |
| `GET /telescope/flags` | the page (`?flag=` opens one flag, `?tab=history` the history) |
| `GET api/apps` | the other apps |
| `GET api/environments` | the environments that have a version |
| `GET api/flags?environment=` | `{version, ruleset}` |
| `GET api/history?environment=` | the versions, newest first |
| `POST api/set` | `{environment, key, flag, seen}`: create a flag, or replace it whole |
| `POST api/enable` | `{environment, key, enabled, seen}` |
| `POST api/remove` | `{environment, key, seen}` |
| `POST api/rollback` | `{environment, number, seen}` |
| `POST api/try` | `{environment, key, user, attributes}`: what the flag answers for that person |

All take `?app=`. Without `environment` it is `production`. `seen` is the version the page was
drawn from. What a change says is in the body, never in the address, which gets logged. `try`
changes nothing and is a `POST` for the same reason. A `POST` must come from the page itself. A
failure of `ask` keeps its status and message; `Broken` says nothing of why.

## Changes

Every change asks for a confirmation and shows what will happen. When somebody else changed that
flag since the page was drawn, it is refused: the page says so, reads again, and does not send it
again by itself.

The page sends back the whole definition it read, changed only where you changed it. Segments,
layers, metrics and the holdout are not part of a definition and are not touched.

The form changes:

- on or off;
- what everyone else gets: one variant, or a split in percent that sums to 100;
- rules of one condition on an attribute: add, change, remove, move up and down.

A rule with a segment, a negation or more than one condition is shown in words, and can be moved or
removed. Everything else of a definition (variants, what it serves when off, people named,
prerequisites, salt, experiment, description) is changed in the JSON view.

A new flag is yes or no (variants `on` and `off`), or several texts. Both start off.

Every change from the page is recorded as made by `dashboard`: the dashboard does not tell who it
let in, and a name sent by the request is not taken.

## Try it

It evaluates the flag with `artery.flags.evaluate_with` over the rules as they are saved, not over
what an app holds in memory at that moment. It publishes no event, so it does not count as a
decision. Attributes are sent as text; one written as a JSON list is sent as a list.

## Limits

- Who may see the page may change every flag of the app, and of the apps in `apps` whose `acts` is
  true. There are no per user rules.
- Who may see the page sees every definition, the ids of the people it names and the segments
  included.
- A request body is at most 256 KB and nests at most 64 deep. A user id is 1,024 bytes at most,
  and a try takes 64 attributes.
- The newest 100 versions are listed, with what was done, when and by whom, and not the definition before and after.
- The page does not refresh by itself.
- Turning a flag to the state it already has is not a conflict: nothing is written.
- Values of a new or changed rule are saved as text. Values left as they were keep their type.
- Segments, layers, metrics and the holdout cannot be changed here. A flag cannot be renamed.
- A part that no flag has is refused, by name, such as `rules.0.conditons`.
- "Other environment" opens one that has nothing yet. It is kept once it has a flag.

## Tests

`blood test packages/artery-flags-ui`: the routes with a made-up `ask`, and once over the real
store with SQLite.

## Module layout

Package `artery-flags-ui` (implementation in `page.blood`, `ui.blood`; tests in `ui_tests.blood`, `wired_tests.blood`).
