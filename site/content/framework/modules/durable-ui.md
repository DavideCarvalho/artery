A page at `/telescope/durable` for the workflow runs of an app: how many are in each status, one
run with its steps and events, and its schedules. A step that waits for other runs links to them. From it you can cancel a run, with or without undoing what it did, try a failed one
again, send a signal, and pause, resume or start a schedule.

```blood
Dep { name: "artery.durable.ui", caps: [.Clock] }
```

`.Clock` comes with `artery.telescope.ui`, which gives the page its look and its access rules.

## Use

Ask it before `artery.telescope.ui.watch`, and give it a closure that answers the questions of
`artery.durable`. With the SQL store, in a `Site`:

```blood
let dashboard = artery.telescope.ui.Config {
    access: .Local
    pages: [artery.telescope.ui.Page { path: artery.durable.ui.PATH, label: "Durable" }]
}
if artery.durable.ui.answer(request, dashboard, [], { app, question => try store.answer_for(app, question) })
    is .Some(page) { return page }
```

`app` is `""` for this app.

## A whole function

The closure can answer from anywhere. This one has one schedule and no runs:

```blood
namespace pages

pub fn durable_page(request: artery.http.HttpRequest) -> Option<artery.http.HttpResponse> {
    let dashboard = artery.telescope.ui.Config { access: .Local }
    artery.durable.ui.answer(request, dashboard, [], { _, question => answer_question(question) })
}

fn answer_question(question: artery.durable.Question) -> Result<artery.durable.Answer, artery.Failure> {
    match question {
        .Runs { .. } => .Ok(.Runs { page: artery.durable.RunsPage { runs: [], next: "", counts: artery.durable.RunCounts {} } })
        .Schedules => .Ok(.Schedules { list: [] })
        _ => .Err(.NotFound { message: "nothing here" })
    }
}
```

It needs `artery`, `artery.durable`, `artery.http` and `artery.telescope.ui` in `package.blood`
too.

## Other apps

Pass `apps`, and the page offers them. `ask` then gets the key of the app picked.

```blood
let apps: Vec<artery.apps.Shown> = [artery.apps.Shown { key: "billing", label: "Billing", acts: false }]
```

With `acts: false` the runs of that app can be seen, not changed. A key that is not in the list
gets 404 and never reaches `ask`.

## Addresses

All under `/telescope/durable`. `?app=` picks another app.

| Request | What it does |
|---|---|
| `GET` | the page. It keeps `status`, `workflow`, `tab` and `run` in its address, so `?run=run-7` links to a run |
| `GET api/apps` | the apps offered |
| `GET api/runs?status=&workflow=&before=&limit=` | a page of runs and the counts. No input or output |
| `GET api/run?id=` | one run with its steps, events, inputs and outputs |
| `GET api/schedules` | the schedules |
| `POST api/cancel?id=`, `POST api/undo?id=`, `POST api/retry?id=` | cancel, cancel and undo, or try a failed run again |
| `POST api/signal?id=&name=` | send a signal. The body is the payload, as JSON |
| `POST api/schedule?name=&do=` | `do` is `pause`, `resume` or `run` |

## Who may

- Every request first passes `dashboard.access`, the same rule as Telescope.
- A `POST` must come from the page itself: another site cannot send it.
- Another app is changed only when its `acts` is true.
- There is no separate read only access for this app: whoever may see the page may change runs.

A `Failure` of `ask` becomes its status and message. `Broken` says only that something went wrong.

## Secrets

Inputs, outputs and step results can hold passwords, tokens or personal data.

- The list has none of them.
- The detail sends them to the browser, which shows them folded until you click.
- The idempotency key of a run is not sent.
- Errors and event details are shown as they are. Do not put secrets in them.

## Limits

- Ids, names, workflows: 200 characters. Signal payload: 64 KB of JSON, nested at most 64 deep.
- One input or output is cut at 64 KB, and all of a run's together at 1 MB.
- The number of steps and events of one run is not limited.
- The list shows at most 1000 runs. Filter to find older ones.
- "Ago" times use the clock of the browser.
- The workflow filter takes the exact name.
- The page asks again every 2 seconds, every 8 when nothing moves, and not while hidden.

## Tests

```sh
blood test packages/artery-durable-ui
```

## Module layout

Package `artery-durable-ui` (implementation in `page.blood`, `ui.blood`; tests in `ui_tests.blood`).
