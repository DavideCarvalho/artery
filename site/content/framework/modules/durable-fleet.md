Workflow runs of several apps.

- **Standalone**: an app keeps its runs in its own database. It needs none of this.
- **Control plane**: a central app keeps the runs of the others. They start, read and signal runs
  through it, and need no database for it, neither the app nor its workers.
- **Federated**: each app keeps its own runs, and one dashboard looks into all of them.

The controllers are the same in each: `artery.durable.start("close_month", input)?`.

| Mode | Where the runs live | Who executes the steps | When another app is down |
| --- | --- | --- | --- |
| Standalone | The app's database | The app's workers | Not affected |
| Control plane | The central app's database | The app's own workers, which ask the central app for work | The central app down: a start or a signal fails with 503, and workers wait and ask again. The app's workers down: its runs wait |
| Federated | Each app's database | Each app's workers | Its page says that it is not answering |

```blood
Dep { name: "artery.durable.sql", caps: [.Clock, .Process] }
Dep { name: "artery.durable.fleet", caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler] }
```

`artery.durable.sql` needs `.Process` beside it, for a worker to hear Ctrl+C and SIGTERM.

The settings are those of [artery.fleet](../artery-fleet/README.md), named `DURABLE_..`. A whole
program, in every mode, is in [examples/fleet](../../examples/fleet).

## An app whose runs are kept by the central one

```blood
let fleet = artery.durable.fleet.from_env()          // DURABLE_CENTRAL_URL and DURABLE_TOKEN
let apis = artery.client.Apis.new(fleet.apis())      // and the app's own

provide { artery.durable.fleet.CentralRuns(fleet.clone()) } { .. }   // in place of SqlRuns
```

A start is asked for again when its answer is lost, and still starts one run: one with no key of
yours is given a key. `signal` and `retry` are not repeated: on a 503 they may have been done.

### Its workers

```blood
let worker = artery.durable.fleet.Worker { name: "billing-1", workflows: ["close_month"] }
provide { artery.durable.fleet.CentralWork(fleet.clone()), artery.durable.sql.Stop.OnSignals } {
    let _ = artery.durable.fleet.work(worker, { job => try dispatch(worker, job) })
}

fn dispatch(worker: artery.durable.fleet.Worker, job: artery.durable.Assignment) -> artery.durable.RunResult
    needs { artery.durable.WorkDesk, artery.durable.sql.Stop, artery.diagnostics.Events, std.sys.Clock } fails { artery.Failure } {
    match job.run.workflow {
        "close_month" => artery.durable.fleet.execute<CloseMonth, Report>(worker, job, { mut ctx, input => try close_month(mut ctx, input) })?
        _ => fail artery.Failure.Broken
    }
}
```

The workflow is the same function a worker with a database runs. Each worker needs a name of its
own.

- The central app hands a run out for `lease_ms` (30 s), counted again at each report. A step must
  take less than that, its report included. When a worker dies, its run is handed out again after
  the lease.
- After each step (`step_budget`) the worker reports, which is one call. A report whose answer is
  lost is sent again until the lease ends, and counts once.
- **A step can happen twice**: when its worker dies before the report, or cannot report in time.
  Give `ctx.step_key()` to what the step calls, as with any worker.
- A run handed out 10 times in a row with no report is marked `failed`.
- A cancelled run stops at the worker's next report. The step in hand runs to its end.
- Times are those of the central app's clock. The worker's own clock may be wrong.

The central app does not believe a worker: a report may add steps and finish those that were open.
One that changes a finished step, another run, or a run it no longer holds is refused, and nothing
of it is written.

A workflow of a worker has children, remote steps and undoing as any. The runs it starts, watches
and cancels are of its own app: one of another app is answered as one that is not there. Ids given
with `child_named` are shared by every app of the central database, so put the name of yours in
them.

## The central app

```blood
let store = artery.durable.sql.SqlStore.new()
let answered = artery.durable.fleet.answer(fleet, request,
    { app, question => try store.answer_for(app, question) },
    { app, question => try store.work_for(app, question) })
if answered is .Some(response) { return response }
```

An app reaches its own runs and nothing else: a run of another app answers as one that is not
there. In the database a workflow of `billing` is `@billing/close_month`, so there is no migration.
The central app's own workers leave those alone unless they name them.

Schedules live in the database's workers. To start a run of `billing` at a time, give a worker of
the central app `schedule("billing-close", "0 6 1 * *", "UTC").runs("@billing/close_month", input)?`.

## One dashboard

```blood
artery.durable.ui.answer(request, dashboard, fleet.others(), { app, question =>
    try artery.durable.fleet.board(fleet, app, question, { app, question => try store.answer_for(app, question) })
})
```

It shows this app's runs, those it keeps for others, and those of `DURABLE_PEERS`, which it asks
as somebody looks. A peer is only read, unless it gave its `DURABLE_ACT_TOKEN` and is named in
`DURABLE_ACTS`. Whoever the dashboard lets in sees every app in it, with inputs and results.

## Limits

- Runs move over HTTPS as JSON, with their inputs and results. A question or a report is at most
  1 MB: `artery.server.Options.max_body` too.
- No broker and no push: workers ask every `poll_ms` (1 s) when there is nothing to do.
- One run at a time for each worker. Start more workers for more.
- Moving an app from its own database to the central one does not move the runs it has: let them end
  first.
- Workers in other languages are not supported.

## Tests

```bash
blood test packages/artery-durable-fleet
```

They run the worker against a real store and lose each question and each answer in turn: the run
ends the same, each step happens once, and the history has it once.

## Module layout

Package `artery-durable-fleet` (implementation in `fleet.blood`, `worker.blood`; tests in `fleet_tests.blood`, `worker_tests.blood`).
