# artery.durable

A deterministic, in-process port of the core durable-workflow engine from
[`@adonis-agora/durable`](../../../adonis/adonis-durable/packages/adonis/src)
to Blood.

The package is self-contained (only `std`, `artery.diagnostics` and, for its tools, `artery.mcp`) and synchronous. Time is never read
from a clock, timers never sleep, and no threads/IO are used: callers pass an
explicit `now_ms: i64` to every time-dependent operation and drive progress with
`tick(now_ms)` plus `run`/`resume`.

## Files

- `package.blood` — package manifest (`artery.durable` `0.32.0`)
- `durable.blood` — implementation (`namespace artery.durable`)
- `links.blood` — children, fans, remote steps and waits for a run
- `undo.blood` — undoing
- `mail.blood` — letters, tasks, updates and rescue
- `events.blood` — start options, events, tags, `patched` and `continue_as_new`
- `durable_tests.blood` — 48 tests
- `README.md` — this file

## Source mapping

Ported from `adonis-durable/packages/adonis/src`:

- `engine.ts` — run lifecycle, `start`/`run`/`resume`/`signal`/`cancel`,
  `settleRun`/`runExecution`, retry scheduling, events, pruning.
- `workflow-ctx.ts` — positional `seq` replay, `step` memoization,
  `sleep`/`sleepUntil`, `waitForSignal`, deterministic `now`.
- `interfaces.ts` / `entities.ts` / `checkpoints.ts` — typed run, step
  checkpoint, status and event records.
- `testing/in-memory-state-store.ts` — in-memory runs/checkpoints, buffered
  signals, list/filter and prune semantics.
- `backoff.ts` — exponential delay, max-delay cap and jitter (deterministic
  seeded jitter here for replay safety).
- `duration.ts` — human duration parser (`ms`, `s`, `m`, `h`, `d`, `w`, decimals,
  whitespace/case-insensitive).
- `errors.ts` — typed failures including fatal/non-determinism/cancellation.

## Public API

### Records and errors

- `WorkflowError` — `StepFailed { step, message }`, `Fatal { message }`,
  `Suspended { wake_at }`, `NonDeterministic { seq, expected, actual }`,
  `Cancelled`, `NotFound { what }`, `Conflict { run_id }`,
  `InvalidInput { message }`, `InvalidDuration { value }`.
  `WorkflowError.message(e) -> str`.
- `RunStatus` — `Pending | Running | Waiting | Completed | Failed | Cancelled`.
- `StepKind` — `Step | Sleep | WaitSignal | Now`.
- `StepStatus` — `Pending | Running | Completed | Failed | Waiting | Cancelled`.
- `SignalOutcome` — `Delivered | Buffered | Duplicate | Stale`.
- `TickKind` — `RunReady | SleepDue | RetryDue`.
- `EventKind` — `RunStarted | RunResumed | RunSuspended | RunCompleted |
  RunFailed | RunCancelled | StepStarted | StepCompleted | StepFailed |
  SignalDelivered | SignalBuffered`.
- `RunRecord` — `id`, `workflow`, `status`, `input_json`, `output_json`,
  `error`, `current_step`, `steps: Vec<StepRecord>`, `created_at`,
  `updated_at`, `wake_at: Option<i64>`, `attempts`, `version`,
  `idempotency_key`.
- `StepRecord` — `seq`, `name`, `kind`, `status`, `attempt`, `max_attempts`,
  `retryable`, `backoff_ms`, `backoff_max_ms`, `jitter`, `input_json`,
  `output_json`, `error`, `started_at`, `finished_at`, `wake_at`.
- `StepPolicy` — `max_attempts`, `backoff_ms`, `backoff_max_ms`, `jitter`,
  `retryable`; constructors `default()`, `retrying(max_attempts, backoff_ms)`,
  `exponential(max_attempts, backoff_ms, backoff_max_ms, jitter)`,
  `permanent(policy)`.
- `RunResult`, `TickAction`, `EngineEvent`, `SignalRecord`, `RunFilter`
  (`all()`, `with_status`, `with_workflow`), `MemoryRunStore`.

All record types derive `Eq`, `Show`, `std.Json`, so they round-trip through
`std.json.encode` / `std.json.decode`. `decode_json<T>(text) -> Option<T>` is a
non-failing helper.

### Store contract — `MemoryRunStore`

```blood
MemoryRunStore.new() -> MemoryRunStore
MemoryRunStore.create(mut s, workflow, input_json, now_ms, idempotency_key) -> RunRecord
MemoryRunStore.insert(mut s, run) -> RunRecord fails { WorkflowError }
MemoryRunStore.find(s, id) -> Option<RunRecord>
MemoryRunStore.load(s, id) -> RunRecord fails { WorkflowError }
MemoryRunStore.save(mut s, run, expected_version) -> RunRecord fails { WorkflowError }
MemoryRunStore.list(s, filter) -> Vec<RunRecord>
MemoryRunStore.delete(mut s, id) -> bool
MemoryRunStore.prune(mut s, before_ms) -> u64
MemoryRunStore.buffer_signal(mut s, run_id, name, payload_json, now_ms) -> bool
MemoryRunStore.has_buffered_signal(s, run_id, name) -> bool
MemoryRunStore.signals_for_run(s, run_id) -> Vec<SignalRecord>
MemoryRunStore.consume_signal(mut s, id) -> bool
MemoryRunStore.push_event(mut s, event)
MemoryRunStore.events_for_run(s, run_id) -> Vec<EngineEvent>
```

`save` is compare-and-set: it fails `WorkflowError.Conflict` when the stored
version differs from `expected_version`, then increments the version. This is
the in-process fencing mechanism preventing lost updates. `create` honours a
non-empty idempotency key by returning the existing run.

### Workflow authoring

A workflow is an ordinary function, run with `Engine.run_with` / `Engine.resume_with`.
Its steps use the services it declares in `needs`:

```blood
fn ship(mut ctx: WorkflowCtx, order: u64) -> str needs { std.sys.Clock } fails { WorkflowError } {
    let packed_at = ctx.step<i64, WorkflowError>("pack", { => std.sys.Clock.wall().ns })?
    let courier = ctx.wait_for_signal<str>("picked_up")?
    "order $order, packed at $packed_at, with $courier"
}

let result = engine.run_with<u64, str>(id, now_ms, { mut ctx, order => try ship(mut ctx, order) })?
```

`ctx.attempt("charge", policy, { => try charge(order) })` makes a step of any function that
fails in its own way: its failure is a failure of the step, retried as the policy says.

Or implement the `Workflow` trait on a struct and pass it to `Engine.run` /
`Engine.resume`. A trait's function cannot declare `needs` in Blood, so the steps of
such a workflow work on its fields only and cannot use a service:

```blood
struct MyWf { pub calls: u64 }

impl Workflow<u64, u64> for MyWf {
    fn run(mut wf: MyWf, mut ctx: WorkflowCtx, input: u64) -> u64 fails { WorkflowError } {
        wf.calls += 1u64
        let a = ctx.step<u64, WorkflowError>("a", { => input + 1u64 })?;
        let sig = ctx.wait_for_signal<u64>("go")?;
        let b = ctx.step_with<u64, WorkflowError>(
            "b",
            StepPolicy.retrying(3u32, 100),
            { => a + sig },
        )?;
        ctx.sleep_until(2000)?
        b
    }
}
```

`WorkflowCtx` primitives (each consumes one positional `seq`):

```blood
WorkflowCtx.step<T: std.Json, E>(mut ctx, name, f: () -> T fails E) -> T fails { WorkflowError, E }
WorkflowCtx.step_with<T: std.Json, E>(mut ctx, name, policy, f: () -> T fails E) -> T fails { WorkflowError, E }
WorkflowCtx.attempt<T: std.Json, E>(mut ctx, name, policy, f: () -> Result<T, E>) -> T fails { WorkflowError }
WorkflowCtx.sleep(mut ctx, duration_ms: i64) -> () fails { WorkflowError }
WorkflowCtx.sleep_until(mut ctx, timestamp_ms: i64) -> () fails { WorkflowError }
WorkflowCtx.wait_for_signal<T: std.Json>(mut ctx, name) -> T fails { WorkflowError }
WorkflowCtx.wait_for_signal_within<T: std.Json>(mut ctx, name, timeout_ms: i64) -> Option<T> fails { WorkflowError }
WorkflowCtx.now_ms(mut ctx) -> i64 fails { WorkflowError }
WorkflowCtx.side_effect<T: std.Json>(mut ctx, make: () -> T) -> T fails { WorkflowError }
WorkflowCtx.set_event<T: std.Json>(mut ctx, key, value: T) -> () fails { WorkflowError }
WorkflowCtx.save(mut ctx) -> () fails { WorkflowError }
```

```blood
/// Ask for an approval and go on without one after two days.
fn publish(mut ctx: WorkflowCtx, post: u64) -> str fails { WorkflowError } {
    // Made once: a replay gives the same number.
    let ticket = ctx.side_effect<u64>({ => post * 31 })?
    ctx.set_event<str>("stage", "waiting for approval")?
    let answer = ctx.wait_for_signal_within<str>("approve", parse_duration("2d")?)?
    ctx.set_event<str>("stage", "publishing")?
    match answer {
        .Some(who) => "ticket $ticket, approved by $who"
        .None => "ticket $ticket, nobody answered"
    }
}
```

### Workflows that use other workflows

```blood
/// Ship every parcel of an order at once, and tell the shop.
fn fulfil(mut ctx: WorkflowCtx, order: Order) -> u64 fails { WorkflowError } {
    let labels = ctx.all<Parcel, Label>("ship_parcel", order.parcels)?
    let text = ctx.call<Order, str>("render_invoice", order)?
    let invoice = ctx.child<str, u64>("file_invoice", text)?
    let _ = ctx.start_child<Order>("thank_customer", order)?
    invoice + labels.len()
}
```

| You write | What happens |
| --- | --- |
| `ctx.child<In, Out>(workflow, input)` | Runs it and waits for its answer. Fails when it fails |
| `ctx.start_child<In>(workflow, input)` | Starts it, answers its id and goes on |
| `ctx.all<In, Out>(workflow, inputs)` | One run for each input, all at once; the answers in the order of the inputs. When some failed, fails and names them |
| `ctx.all_with<In, Out>(workflow, inputs, Fan { at_once: 20 })` | The same, 20 at a time. `fail_fast: true` stops at the first failure and cancels the rest |
| `ctx.all_settled<In, Out>(workflow, inputs)` | `all` that never fails: a `Settled.Done` or `Settled.Failed` for each |
| `ctx.wait_for_run<Out>(run_id)` | Waits for any run, whoever started it. `wait_for_run_within` gives up after a time |
| `ctx.call<In, Out>(step, input)` | A step that a worker somewhere else does. `call_with` takes a retry policy, `call_all` many inputs |

- While it waits, a run uses no worker. It is resumed once for each part of a fan, not once for
  each child.
- A child is a run like any other, with an id made of its parent's: `run-7.2` is the child of step
  2 of `run-7`. `child_named` and `start_child_named` take an id of yours, and start one run for
  each id. An id has at most 64 bytes, which is also how deep families go.
- The child exists if and only if its parent recorded that it waits for it, whatever dies in
  between.
- Cancelling a run cancels the children it waits for, not those of `start_child`.
- Two workflows that wait for each other wait for ever: give one of them a time limit.

A **remote step** is a run of the workflow `step:<name>`, so any worker can take it: another
process, another app of the fleet, a machine with a graphics card. That worker answers it with
`remote_step`, whose function fails in its own way and is retried as the caller said:

```blood
store.work_claim<RemoteInput, std.json.Value>(claim, { mut ctx, given =>
    try artery.durable.remote_step<Order, str, RenderError>(mut ctx, given, { order => try render(order) })
})?
```

It costs what a run costs. For work of the same process use `step`.

### Undoing what was done

Write how to undo a step right after it, with Blood's own `errdefer`:

```blood
fn book(mut ctx: WorkflowCtx, trip: Trip) -> str needs { Airline, Bank } fails { WorkflowError } {
    let policy = StepPolicy.retrying(3, 1000)
    let seat = ctx.attempt("reserve_seat", policy, { => try Airline.reserve(trip) })?
    errdefer ctx.undo("release_seat", { => try Airline.release(seat) })
    let paid = ctx.attempt("charge", policy, { => try Bank.charge(trip) })?
    errdefer ctx.undo("refund", { => try Bank.refund(paid) })
    ctx.child<Trip, str>("issue_ticket", trip)?
}
```

When the ticket cannot be issued, the charge is refunded and then the seat released, and the run
ends `failed` with the error of the ticket.

- Nothing is undone while a step will still be tried again, nor when the run only waits.
- The failure is saved before anything is undone, and each undo is saved as a step: after a crash
  the undoing goes on where it was. As any step, one undo can happen twice.
- An undo is tried 5 times (`undo_with` takes a policy). One that still fails does not stop the
  others, and the run's error names it: `could not undo: refund`.
- `cancel` stops a run and undoes nothing. `cancel_undoing` undoes first, also in the children it
  waits for. A worker does it, so the run is `cancelled` a moment later.
- A run that was undone cannot be retried: start another.
- A run that is given up, because it keeps killing its workers, is not undone.

### How a run is started

```blood
let options = artery.durable.StartOptions {
    key: "order-${order.id}"
    tags: ["vip"]
    attributes: [artery.durable.Attribute { name: "customer", value: "${order.customer}" }]
    priority: 5
    queue: .Some(artery.durable.Queue { key: "customer:${order.customer}", limit: 2 })
}
let id = artery.durable.start_with("ship", order, options)?
```

| Option | What it does |
| --- | --- |
| `key` | The same key answers the first run, as `start_once` |
| `id` | The id of the run, in place of the next `run-..`. The same id answers the first run too |
| `priority` | 0 to 1000. Of the runs that are due, the higher begin first. A steady flow of them keeps the lower ones waiting |
| `at` | The run begins at this moment, in epoch milliseconds |
| `queue` | At most `limit` runs of one `key` go at once, whatever their workflow. The others wait in line. `max_waiting` refuses a start when the line is that long: `Some(0)` never waits |
| `tags`, `attributes` | To find it: `list_runs(RunsWanted { tag: "vip", attributes: [..] })`. A workflow writes its own with `ctx.add_tag` and `ctx.set_attribute` |

- A run keeps its place in the queue while it sleeps or waits, until it is over. One that fails gives it
  up, and gets in line again when it is retried.
- `rate: .Some(Rate { count: 10, every_ms: 60_000 })` in a queue lets ten begin in a minute, however soon they
  end.
- `within_ms` cancels the run, undoing what it did, when it is not over so long after its start.
- The limits are those of the last start. `store.set_queue_limit` changes it before that.

### Events

A signal is for one run. An event is for whoever waits for it:

```blood
let paid = ctx.wait_for_event<Paid>("payment.settled", [Attribute { name: "order", value: "$order" }])?
```

```blood
let heard = artery.durable.publish("payment.settled", Paid { order: 42, cents: 9900 })?
```

`matching` names fields of the payload and their values. An event published since the run was started
counts, also when the run gets to its wait later. `wait_for_event_within` gives up after a time.

To have an event start runs, give the workers a trigger: see
[artery.durable.sql](../artery-durable-sql/README.md#events-that-start-runs).

### One run for each key

A signal has a name, and one of each name waits at most. Letters are many, and a run reads them one after
another, in the order they came. Such a run is the only one that touches its state:

```blood
fn cart(mut ctx: WorkflowCtx, start: Cart) -> Cart fails { WorkflowError } {
    let cart = start.clone()
    for _ in 0..200 {
        let letter = ctx.receive()?
        cart.apply(letter.read<Change>()?)
        ctx.set_event<Cart>("cart", cart)?
        ctx.reply<u64>(letter, cart.total())?
    }
    ctx.continue_as_new<Cart, Cart>(cart)?
}
```

- `artery.durable.send("cart", user, Cart {}, change)?` leaves a letter with the cart of `user`. When there is
  none, it begins with `Cart {}`. In a workflow it is `ctx.send`, once.
- `let total = ctx.ask<Cart, Change, u64>("cart", user, Cart {}, change)?` waits for the `reply`.
- `ctx.receive_within` gives up after a time, and `ctx.receive_many(50, 5000)` takes up to 50, or those of
  the 5 seconds after the first.
- Its id is the workflow and the key, `cart:42`, at most 64 bytes together.

### Work that somebody outside finishes

| In the workflow | From outside |
| --- | --- |
| `ctx.task<T, E>("scan", policy, { => try send_out(id) })?` hands work out and waits | `artery.durable.complete_task(id, "scan", result)?`, `fail_task(id, "scan", why)?` |
| `ctx.on_update<T>("address")?` waits for a value | `artery.durable.update(id, "address", new)?` answers whether the run was waiting. One that comes too early is not kept |
| `ctx.breakpoint("after_import")?` waits for a person | `artery.durable.resume_from(id, "after_import")?`, or the signal in the dashboard |

For a webhook, give the other side a [signed link](../artery-links/README.md) to a controller of yours, and
send the signal or `complete_task` there: the signature says that whoever calls was given that run.

### When it fails

- `ctx.or_rescue` hands a failure to another workflow, and ends with what that one answers:

  ```blood
  fn import_file(mut ctx: WorkflowCtx, file: File) -> Report fails { WorkflowError } {
      let outcome = try read_all(mut ctx, file)
      ctx.or_rescue<File, Report>(move outcome, file, "fix_import")?
  }
  ```

  The other workflow takes a `Rescue`, with the input and the error.
- `artery.durable.retry(id)?` goes on from the step that failed, and `retry_with(id, input)?` starts another run
  with an input that is right.
- `ctx.child_within` and `ctx.call_within` give up on another run after a time, and cancel it.

### Workflows that change, and that never end

`ctx.patched` lets new code in while old runs go on:

```blood
if ctx.patched("two_taxes")? {
    let _ = ctx.step<u64, WorkflowError>("taxes", { => both(order) })?
} else {
    let _ = ctx.step<u64, WorkflowError>("tax", { => one(order) })?
}
```

A run that is already past that place in the old code keeps to it. New ones take the new code.

A workflow that loops goes on as a new run before its history is long, for each step replays all before it:

```blood
fn watch(mut ctx: WorkflowCtx, start: Totals) -> Totals fails { WorkflowError } {
    let totals = start.clone()
    for _ in 0..100 {
        let sale = ctx.wait_for_signal<Sale>("sale")?
        totals.cents += sale.cents
    }
    ctx.continue_as_new<Totals, Totals>(totals)?
}
```

`run-7` is followed by `run-7~1`, which has the signals nobody read, the tags, the place in the queue and
whoever waits for the first. `signal`, `cancel` and `ctx.wait_for_run` take the first id and find the last run.

Semantics:

- **Positional checkpoints**: sequence numbers start at 0 per execution turn
  and advance once per primitive. Completed checkpoints short-circuit without
  invoking the closure (the output is decoded from JSON). Failed/running
  checkpoints re-execute, preserving the TypeScript `localStep` behaviour.
- **Non-determinism**: reusing a `seq` with a different name (or primitive
  kind) fails with `WorkflowError.NonDeterministic { seq, expected, actual }`
  and marks the run failed. Same-name steps are distinguished by `seq` only.
- **Steps**: a failed closure records the failed checkpoint and propagates the
  typed failure. `Fatal` (and policy `retryable: false`) fails the run
  immediately. Otherwise, if `attempt < max_attempts`, the run becomes
  `waiting` with `wake_at = now_ms + backoff_delay(...)`; otherwise it fails.
  Retries re-enter the workflow from the top through `tick` + `resume`.
- **Backoff**: `base * 2^(attempt-1)`, capped by `backoff_max_ms` and
  `MAX_BACKOFF_MS` (2^31-1). Jitter is deterministic over
  `(run_id, seq, attempt)` producing 50%–100% of the capped delay, rather than
  TS `Math.random`, so replays are reproducible.
- **Sleep / timers**: `sleep`/`sleep_until` record a `Sleep` checkpoint with
  `wake_at` and suspend with `WorkflowError.Suspended`. Replay before
  `now_ms >= wake_at` re-suspends without running the body; at/after `wake_at`
  the checkpoint completes and the body continues. `sleep(0)` completes
  immediately.
- **Signals**: `wait_for_signal` checks a recorded checkpoint first (replay),
  then consumes a buffered signal for `(run_id, name)` if present, otherwise
  records a `Waiting` checkpoint and suspends. `Engine.signal` completes a
  matching waiting checkpoint and moves the run to `pending` (`Delivered`), or
  buffers the payload (`Buffered`); a duplicate buffered name returns
  `Duplicate` and a terminal run returns `Stale`.
- **Signals with a time limit**: `wait_for_signal_within` answers `.None` once
  `timeout_ms` passed since the wait began, also after a restart. A signal that
  comes later is buffered for the next wait of its name. `0` only looks whether
  one is there.
- **Side effects**: `side_effect` runs `make` once and records its value, for an
  id or a random number. It has no retries: work with effects is a `step`.
- **Published values**: `set_event` records a value under a key, which
  `RunRecord.get_event<T>(key)` reads while the run goes on. The last one wins.
  Both are recorded as steps with `attempt` 0, and publish no step event.
- **Saving**: a store that commits as it goes has everything before a step saved
  when the step starts. `save` asks for it earlier, for a body that does
  something of its own between steps.
- **Deterministic time**: `ctx.now_ms()` is a checkpointed `Now` step. Its
  first execution records `clock_ms`; replays return the recorded value even
  when the resumed wall time is later.

### Engine

```blood
Engine.new() -> Engine
Engine.with_store(store) -> Engine
Engine.start<In: std.Json>(mut e, workflow, input, now_ms) -> str
Engine.start_with_key<In: std.Json>(mut e, workflow, input, now_ms, idempotency_key) -> str
Engine.get_run(e, run_id) -> Option<RunRecord>
Engine.load_run(e, run_id) -> RunRecord fails { WorkflowError }
Engine.list_runs(e, filter) -> Vec<RunRecord>
Engine.history(e, run_id) -> Vec<StepRecord> fails { WorkflowError }
Engine.events(e, run_id) -> Vec<EngineEvent>
Engine.all_events(e) -> Vec<EngineEvent>
Engine.delete_run(mut e, run_id) -> bool
Engine.prune(mut e, before_ms) -> u64
Engine.run<In: std.Json, Out: std.Json, W: ?Discard + Workflow<In, Out>>(
    mut e, run_id, now_ms, mut workflow,
) -> RunResult fails { WorkflowError }
Engine.resume<In: std.Json, Out: std.Json, W: ?Discard + Workflow<In, Out>>(
    mut e, run_id, now_ms, mut workflow,
) -> RunResult fails { WorkflowError }
Engine.signal<P: std.Json>(mut e, run_id, name, payload, now_ms) -> SignalOutcome fails { WorkflowError }
Engine.cancel(mut e, run_id, now_ms) -> RunResult fails { WorkflowError }
Engine.cancel_undoing(mut e, run_id, now_ms) -> RunResult fails { WorkflowError }
Engine.tick(mut e, now_ms) -> Vec<TickAction>
```

`run` and `resume` do not throw workflow failures: they settle the run as
`failed` (or `waiting` for retry/suspension) and return the `RunResult`. The
`fails { WorkflowError }` row on engine methods covers infrastructure errors
(`NotFound`, input decode failure stored as failed run, CAS `Conflict`).
Terminal runs (`completed`/`cancelled`) are returned unchanged; a `waiting`
run whose timer is not due (or whose signal has not arrived) is returned
unchanged without executing the body; `failed` runs may be resumed manually.

`tick(now_ms)` is the scheduler. It reports `pending` runs as `RunReady`,
promotes `waiting` runs with `wake_at <= now_ms` to `pending`, and reports them
as `SleepDue` or `RetryDue`. It does not execute workflow bodies itself; the
caller invokes `resume` for each returned action. `now_ms` is always supplied
by the caller.

`cancel(run_id, now_ms)` moves non-terminal/non-completed runs to `cancelled`
with error `"cancelled"`, marks running/waiting checkpoints `cancelled`, and is
idempotent for completed/cancelled runs. `cancel` does not depend on a clock
value beyond recording `updated_at`.

Events are stored in `MemoryRunStore.events`: run started/resumed/suspended/
completed/failed/cancelled, step started/completed/failed, and signal
delivered/buffered.

## Notable differences from TypeScript

- **No stored callables / async**: Blood closures are second-class, so the
  workflow body is implemented with the `Workflow` trait and passed on each
  `run`/`resume`; the engine stores no closures. Steps are synchronous closures
  and are replayed positionally.
- **Explicit scheduler**: TypeScript timers wake runs in the background. Here
  `tick(now_ms)` only reports/promotes due runs; the caller then calls
  `resume`.
- **Suspension as control flow**: `WorkflowError.Suspended` is the Blood
  equivalent of the internal `WorkflowSuspended` exception; the engine catches
  it and settles the run as `waiting`.
- **Explicit `now_ms`** everywhere instead of `Date`/clock reads, and
  deterministic seeded jitter instead of `Math.random`.
- **Store**: only the in-memory run store with version CAS is provided; there
  is no `race` and no step event/log streaming.
- **`ctx.transaction`** is `artery.durable.sql.keep_step`. A workflow is given a version by its name, `ship@2`,
  or changed in place with `ctx.patched`.
- **Undoing**: TypeScript gives each step its `compensate`. Here it is `errdefer ctx.undo(..)`.
- **Step timeout**: not implemented (synchronous in-process closures cannot be
  preempted).
- **Error messages**: step failures are surfaced as
  `step '<name>' failed: <message>` and fatal failures as `fatal: <message>`;
  stack traces are not modelled.

## Intentionally omitted

Lucid/Postgres/Redis adapters and queues, BullMQ/transports, admission/singleton gates and queue backpressure, React UI, the Adonis
IoC provider, OpenTelemetry/Telescope/diagnostics bridges, event triggers and
fan-out subscribers, the ESLint plugin and
Python/JS SDKs.

## The other packages

| Package | What it adds |
| --- | --- |
| [artery.durable.sql](../artery-durable-sql/README.md) | Runs in a database, workers and schedules |
| [artery.durable.ui](../artery-durable-ui/README.md) | A dashboard of runs and schedules |
| [artery.durable.fleet](../artery-durable-fleet/README.md) | Runs of several apps: a central one that keeps them, workers without a database, one dashboard |

Controllers use the `Runs` service, which is the same wherever the runs are kept:

```blood
let id = artery.durable.start("close_month", CloseMonth { month: input.month })?
let _ = artery.durable.signal(id, "approved", Approval { by: user.name })?
let run = artery.durable.find_run(id)?
```

`start_once` takes a key, `cancel`, `cancel_undoing` and `retry` an id, and `list_runs` gives a page, newest first.

## Keeping runs in a database

[`artery.durable.sql`](../artery-durable-sql/README.md) keeps runs, steps and signals in SQLite or
PostgreSQL, with leases for several workers, a worker loop, cron schedules that start runs and roles
for API and worker processes. It uses the parts of a turn that `Engine.run` is made
of: `open_turn` and `close_turn` only change the engine's store, and `run_turn` only executes the
workflow, stopping after a given number of new steps. `WorkflowCtx.step_key()` is a stable
idempotency key for the next step.

## Tools for agents

`tools.blood` offers a `MemoryRunStore` (`Engine.store`) to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `durable:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
durable_tools() -> artery.mcp.Toolset
call_durable_tool(store: MemoryRunStore, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `durable_list_runs` | `status`, `workflow`, `page`, `limit` |
| `durable_get_run` | `id`, `page`, `limit` (of its steps, returned as `items`) |

- Inputs, outputs, signal payloads and idempotency keys never leave; only byte sizes do.
- Error messages do, with e-mail addresses masked and cut at 500 bytes. They are written by the
  application: one that puts a secret in an error exposes it here.

## Events

Published with lib `durable` through the `Events` service of `artery.diagnostics`.
`Engine.start`, `start_with_key`, `run`, `resume`, `signal` and `cancel` declare
`needs { artery.diagnostics.Events }`. The `Workflow` trait and `WorkflowCtx` do
not: the engine publishes a turn's steps when the workflow body returns.

| Event | When | Fields |
| --- | --- | --- |
| `run_started` | A run was created, or a turn resumed it | `run`, `workflow`, `resumed` |
| `step_completed` | A step ran and its result was recorded (not on replay) | `run`, `workflow`, `step`, `attempt` |
| `step_failed` | A step ran and failed | `run`, `workflow`, `step`, `attempt`, `will_retry` |
| `run_waiting` | A run parked | `run`, `workflow`, `reason` (`signal`, `event`, `mail`, `runs`, `timer`, `retry`), `step`, `wake_at` (absent for signals) |
| `signal_received` | A signal reached a run that was waiting for it | `run`, `workflow`, `signal` |
| `run_completed` | A run finished | `run`, `workflow` |
| `run_failed` | A run failed or was cancelled | `run`, `workflow`, `reason`, `cancelled` |

Inputs, outputs, signal payloads and error messages are never published;
`reason` on `run_failed` is the error variant. Reusing an idempotency key
creates nothing and publishes nothing, and the first turn of a new run adds no
second `run_started`. Buffered, duplicate and stale signals are not published.
The history in `Engine.events` is unchanged.

## Tests

From the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-durable
blood test --engine vm packages/artery-durable
blood check
blood lint packages/artery-durable
```

The suite has 48 tests covering store create/load/versioned save, CAS
conflicts, idempotency keys, list/filter, delete/prune, JSON round-trip,
duration parsing, backoff caps/jitter, linear workflows, replay memoization
across suspensions, same-name steps, non-determinism, deterministic
`now_ms`, failure checkpoints, retries/backoff via `tick`, max-attempt and
permanent/fatal failures, manual retry, sleep/timer scheduling, signal
wait/buffer/duplicate/stale/multi-wait ordering, cancellation, run isolation,
events, pruning and invalid stored input.
