# Events

**Everything Artery does emits an event. Anyone who wants to can read
them.**

Events are not an add-on package and not something you opt into. They are
Artery's nervous system: the cache, the limiter, the lock, the router, the
config store, the flags evaluator, the authorization service, the workflow
engine, the payment manager and every other module publish on the same bus,
with the same envelope, in the same process.

## Where modules send events

Modules publish through a service, `artery.diagnostics.Events`. A function that
publishes says so in its signature with `needs { artery.diagnostics.Events }`,
and you decide what happens to the events by providing a layer:

| Layer | What it does |
| --- | --- |
| `Events.Silent` | Drops everything. The default for a `main` that names the service. |
| `Events.Recorded()` | Keeps events in memory. Read them with `EventLog.all` or `EventLog.drain`. |
| `Events.Traced(trace_id)` | Stamps a trace id on every event, then passes it on. |
| `artery.context.Scope.With(context)` | Stamps the trace, request, tenant and user of the [context](/docs/modules/context/), then passes it on. |
| `artery.telescope.Recorder.Memory(..)` | Records every event in [Telescope](/docs/modules/telescope-ui/), then passes it on. |
| Your own | Any layer that implements `listening` and `publish`. |

```blood
test "a second worker cannot take the lock" {
    provide { artery.diagnostics.Events.Recorded() } {
        let locks = artery.lock.Manager.new()
        let _ = locks.acquire("invoice:42", "worker-a", .None, 1_000)
        let _ = locks.acquire("invoice:42", "worker-b", .None, 1_250)

        let events = artery.diagnostics.EventLog.drain()
        assert events[1].channel() == "artery:lock:conflict"
    }
}
```

A layer that also `needs { artery.diagnostics.Events }` can forward to the one
below it, so several readers see the same event. Payloads are built only when a
layer says it is listening.

An operation that takes no clock publishes with `ts` 0. `Events.Recorded`
stamps those events with the latest time it has seen.

Payloads never carry passwords, tokens, session ids, key material, plaintext or
secret config values. Cache keys, limiter keys and lock names are published as
you wrote them, so do not build them from secrets.

## Putting modules together

Layers are how Artery modules compose. Each one adds something and hands the
event on, and none of them knows about the others:

```blood
provide {
    artery.diagnostics.Events.Silent,
    artery.telescope.Recorder.Memory(
        artery.telescope.Telescope.new(),
        artery.telescope.DiagnosticsWatcher.new(),
    ),
} {
    let request = artery.context.Context { trace_id: "t1", tenant_id: .Some("acme") }
    provide { artery.context.Scope.With(request) } {
        // Locks, payments, cache: everything this calls is recorded
        // under trace t1 and tenant acme.
        place_order()?
    }
    let story = artery.telescope.Recorder.by_trace("t1")
}
```

`story` holds what every module did for that request, in order. Leave out a layer
and the rest keeps working. [App](/docs/modules/app/) provides the recorder
together with the other links between modules, from one configuration. Within one `provide`, layers that take arguments stack
left to right, so put readers first and the context last.

## The shape of an event

Every event is a `DiagnosticEvent`:

```blood
pub struct DiagnosticEvent {
    pub v: u64                  // schema version (1)
    pub ts: u64                 // when it happened, ms
    pub lib: str                // module: "cache", "http", "flags", ...
    pub event: str              // "hit", "matched", "evaluated", ...
    pub trace_id: Option<str>   // correlated work, if any
    pub payload: Payload        // structured, typed JSON-like value
    pub duration_ms: Option<u64>
    pub span_id: Option<str>
    pub phase: Option<Phase>    // Start, End, AsyncStart, AsyncEnd, Error
    pub request_id: Option<str> // who the work was for, filled by the context
    pub tenant_id: Option<str>
    pub user_type: Option<str>
    pub user_id: Option<str>
}
```

A **channel name** is just `artery:<module>:<event>`, and a span phase is the
same name with `:<phase>` appended:

```text
artery:cache:hit
artery:http:request:start
artery:durable:run_completed:end
artery:resilience:breaker_opened:error
```

`parse_channel_name` and `validate_channel` enforce the wire rules; channel
names are parsed once and matched by lib, event, phase or whole channel without
allocating on the hot path.

## Reading events

A reader implements one method. The bus is generic over the handler type, so
dispatch is static and the compiler monomorphizes it per reader:

```blood
namespace app.audit

pub struct Audit { pub lines: Vec<str> }

impl Handler for Audit {
    fn on_event(mut h: Audit, event: DiagnosticEvent) -> () fails { HandlerError } {
        h.lines.push(event.lib + ":" + event.event)
    }
}

pub fn watch() -> Bus<Audit> {
    let mut bus = Bus.new<Audit>()
    let _ = bus.subscribe_lib("cache", Audit { lines: [] })
    bus
}
```

Subscribe by **lib** (every event a module emits), by **event** (that event
from any module), by **phase**, by **whole channel**, or to **everything**:

| Call | Matches |
| --- | --- |
| `subscribe_all(handler)` | every event |
| `subscribe_lib(lib, handler)` | everything from one module |
| `subscribe_event(event, handler)` | one event name across modules |
| `subscribe_channel(name, handler)` | one exact `artery:lib:event` |
| `subscribe_span(lib, event, handler)` | start/end/error phases of a span |
| `subscribe_phase(lib, event, phase, handler)` | one phase |

Each subscription returns a `Subscription` you can inspect (`subscriber_counts`,
`handler_view`, `take_handler`) or remove (`unsubscribe`). When a module
emits, `Bus.emit` returns an `EmitReport { matched, delivered, failed }`, and a
handler that fails is counted in `BusStats.handler_errors` — a broken reader
never breaks the emitter. With no matching subscriber, the envelope is never
built: `stats.skipped` counts it and the hot path pays a single check.

### Spans

Anything with a duration is a span. Start it when work begins, finish it with
the result, error or payload:

```blood
let span = bus.start_span("durable", "run", Payload.Text(run_id), trace_id, now_ms)
// ... do the work ...
let report = span.finish_with(mut bus, now_ms + 12, result_payload)
```

`finish` emits the end phase with `duration_ms`; `fail` and `fail_with` emit
the error phase with the failure payload. Spans carry a `span_id` of the form
`<started_ms>-<counter>` and share the `trace_id` with everything else in the
same piece of work.

### Recording and replaying

Sometimes you don't want a callback — you want the events later. `Relay`
implements `Handler` and just records:

```blood
let mut relay: Bus<Relay> = Bus.new<Relay>()
let _ = relay.subscribe_all(Relay.all())
// ... later ...
let events = relay.take_handler(sub).events
```

`Bus.publish_event` and `Bus.replay` move recorded envelopes into another bus
without altering `ts`, `payload`, `trace_id`, `duration_ms`, `span_id` or
`phase`. `encode_event` and `decode_event` serialize the same envelope as
JSON, which is the wire format the [Telescope server](/docs/modules/telescope-server/)
ingests.

## What reads the bus by default

The bus is the extension point, and Artery's own observability is built
on it:

| Reader | What it does with events |
| --- | --- |
| **Diagnostics** (`artery.diagnostics`) | The bus itself: channels, subscriptions, spans, stats, relays, conformance checks. |
| **Telescope** (`artery.telescope`) | Keeps entries, samples by rate, redacts secrets, fingerprints duplicates, raises alerts when a window threshold is crossed. |
| **Telescope server** (`artery.telescope.server`) | Central ingest per app with token auth, dedupe, retention and trace queries. |
| **Durable** (`artery.durable`) | Run/step signals and audit: what ran, what waited, what completed or failed. |
| **Authorization** (`artery.authz`) | Decisions and cache invalidations for audit and explain. |
| **Agent** (`artery.agent`) | Tool calls, denials and pending proposals from the governance gate. |

Your own readers sit beside those: an audit trail is a `Handler` writing to
your store, a metrics exporter is a `Handler` incrementing counters, and a
test assertion is a `Handler` asserting the event happened.

## Event catalog

Every event the modules publish. Each module page lists the fields.

{{EVENT_CATALOG}}

## Guarantees and limits

- **In-process and synchronous.** `emit` dispatches inline in the caller's
  stack. There are no background threads, queues or timers hidden in the bus.
  Shipping events off-process is a `Relay` plus whatever transport you choose.
- **Explicit time.** `ts` is passed in (`now_ms: u64`), never read from a
  hidden clock, so a test can replay the same sequence and get the same bytes.
- **Reader failures are isolated.** `HandlerError` from one subscriber is
  recorded in `EmitReport.failed` and `BusStats.handler_errors`; other
  subscribers and the emitter continue.
- **No process-global registry.** A bus is a value and `Events` is a service.
  Nothing is published to a place you did not provide.
- **Payloads are typed.** `Payload` is `Null`, `Bool`, `Int`, `Uint`, `Text`,
  `List` or `Map` with string keys; `check_event` rejects malformed envelopes.
- **Synchronous spans only.** Async phase names exist on the wire for
  compatibility, but the synchronous core emits start, end and error.
- **Out of scope.** Node's `diagnostics_channel`, OpenTelemetry exporters,
  Redis/queue transports and any React UI are deliberately left out of the
  built-in core.
