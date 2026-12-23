# artery.diagnostics

Blood port of `@adonis-agora/diagnostics` (core, synchronous, in-process).

Source: `/home/dudousxd/personal/oss/adonis/adonis-diagnostics/packages/core/src/`
(`types.ts`, `channel.ts`, `trace.ts`, `registry.ts`, `subscriber.ts`,
`listeners.ts`, `relay.ts`, `conformance.ts`) and its `docs/` / `test/`.

The TS package is a thin convention over `node:diagnostics_channel`: point
events on `artery:<lib>:<event>`, span phases on `artery:<lib>:<event>:<phase>`,
and subscribers. This port keeps that model as a self-contained in-process bus
with explicit clocks (`now_ms: u64`), explicit trace ids and structured payloads.

## Ported API

| TypeScript | Blood |
| --- | --- |
| `channelName`, `CHANNEL_PREFIX`, `SCHEMA_VERSION` | `channel_name`, `CHANNEL_PREFIX`, `SCHEMA_VERSION` |
| `traceChannelNames`, `SPAN_SCHEMA_VERSION` | `trace_channel_names`, `span_channel_name`, `SPAN_SCHEMA_VERSION`, `Phase.{name,parse}` |
| `parseChannelName`, `ChannelRef` | `parse_channel_name`, `ChannelRef` |
| (wire boundary rules from `channel.ts` / `relay.ts`) | `validate_channel`, `is_valid_channel`, `ChannelError.{EmptyLib, EmptyEvent, LibHasColon}` |
| `DiagnosticEvent`, `SpanEvent` | `DiagnosticEvent` (one envelope; optional `span_id`, `phase`, `duration_ms`) |
| opaque `payload: unknown` | `Payload.{Null, Bool, Int, Uint, Text, List, Map}` + `Field` |
| `emit(lib, event, payload, opts)` | `Bus.emit(lib, event, payload, trace_id, now_ms)` / `Bus.emit_with(..., EmitOptions, now_ms)` |
| `onDiagnostic` / `subscribe` / `unsubscribe` | `Bus.subscribe*` -> `Subscription`, `Bus.unsubscribe` |
| `trace(lib, event, fn, payload, opts)` | `Bus.start_span(...) -> Span`, `Span.finish(now_ms)` / `finish_with(now_ms, result)` / `fail(now_ms, error)` / `fail_with(now_ms, payload)` |
| `registeredChannels` / `registerChannel` | `Bus.channels()`, automatic registration on emit/start_span/publish |
| `parseChannelName`, `ChannelSelection`, `createChannelSelector` | `parse_channel_name`, `ChannelSelection.{everything, libs, matches}`, `Relay` |
| `conformance.ts` token-name guard | `check_event` / `conforms` envelope-shape check (no Symbol tokens in Blood) |
| JSON wire export (implicit in TS transport) | `encode_event` / `decode_event` via `std.Json` |

### Envelope

```blood
pub struct DiagnosticEvent {
    pub v: u64                  // SCHEMA_VERSION / SPAN_SCHEMA_VERSION (both 1)
    pub ts: u64
    pub lib: str
    pub event: str
    pub trace_id: Option<str>
    pub payload: Payload
    pub duration_ms: Option<u64>
    pub span_id: Option<str>
    pub phase: Option<Phase>    // Start, End, AsyncStart, AsyncEnd, Error
}
```

### Bus and handlers

```blood
pub trait Handler {
    fn on_event(mut h: Self, event: DiagnosticEvent) -> () fails { HandlerError }
}

pub struct Bus<H> { ... }
pub fn Bus.new<H: Handler>() -> Bus<H>
pub fn Bus.subscribe<H: Handler>(mut b: Bus<H>, lib: str, event: str, move handler: H) -> Subscription
pub fn Bus.subscribe_channel<H: Handler>(mut b: Bus<H>, name: str, move handler: H) -> Subscription
pub fn Bus.subscribe_phase<H: Handler>(mut b: Bus<H>, lib: str, event: str, phase: Phase, move handler: H) -> Subscription
pub fn Bus.subscribe_span<H: Handler>(mut b: Bus<H>, lib: str, event: str, move handler: H) -> Subscription
pub fn Bus.subscribe_lib<H: Handler>(mut b: Bus<H>, lib: str, move handler: H) -> Subscription
pub fn Bus.subscribe_event<H: Handler>(mut b: Bus<H>, event: str, move handler: H) -> Subscription
pub fn Bus.subscribe_all<H: Handler>(mut b: Bus<H>, move handler: H) -> Subscription
pub fn Bus.unsubscribe<H: Handler>(mut b: Bus<H>, sub: Subscription) -> bool
pub fn Bus.handler_view<H: Handler>(b: Bus<H>, sub: Subscription) -> Option<view H>
pub fn Bus.take_handler<H: Handler>(mut b: Bus<H>, sub: Subscription) -> Option<H>
pub fn Bus.subscriber_counts<H: Handler>(b: Bus<H>, sub: Subscription) -> Option<(u64, u64)>
pub fn Bus.subscriber_count<H: Handler>(b: Bus<H>) -> u64
pub fn Bus.stats<H: Handler>(b: Bus<H>) -> BusStats
pub fn Bus.channels<H: Handler>(b: Bus<H>) -> Vec<str>
```

`emit` returns `EmitReport { matched, delivered, failed }` (`.listened()` is
`matched > 0`). `BusStats { published, skipped, delivered, handler_errors }`
carries cumulative counters. `EmitOptions { trace_id, duration_ms }`.
`Relay { selection, events }` implements `Handler`, so a `Bus<Relay>` records
events; `Relay.drain`, `Relay.len`, `Relay.record`, `Relay.replay_into` and
`Bus.{publish_event, replay}` move or replay envelopes into another bus without
altering `ts`, `payload`, `trace_id`, `duration_ms`, `span_id` or `phase`.

Span handles expose `Span.lib`, `.event`, `.span_id`, `.trace_id`, `.started_ms`,
`.payload`, `.active`. `start_span` returns an inactive handle (no span id, no
event) when no span phase channel has a subscriber. Finishing or failing
deactivates the handle, so a second terminal call publishes nothing.

## Behaviour notes

- Channel names are `artery:<lib>:<event>` for point events and
  `artery:<lib>:<event>:<phase>` for spans. `parse_channel_name` splits on the
  first `:` after the prefix, so dotted names and later colons stay in the
  event. Validation rejects an empty lib, a lib containing `:`, and an empty
  event; events may contain `.` and `:`.
- Exact subscriptions (`subscribe`) match only the point channel. Lib
  subscriptions match every channel of the lib, including span phases; event
  subscriptions match one event name across libs and phases; `subscribe_span`
  matches all five phase channels of one pair; `subscribe_phase` /
  `subscribe_channel` match one exact wire channel.
- `emit` gates before building an envelope: with no matching subscriber it
  increments `skipped` and returns a zero report. Channel registration still
  happens, mirroring `getChannel` in TS.
- Handler failures are caught per subscriber: other subscribers still receive
  the event, `EmitReport.failed` and `BusStats.handler_errors` count the
  failure, and `emit` never fails.
- Span start/end/error share `span_id` and `trace_id`; `duration_ms` is
  `max(0, now_ms - started_ms)` and is `None` on start. `finish` uses
  `Payload.Null`; `finish_with` carries the result payload; `fail` carries
  `Payload.Text(error)`.
- `conformance` checks envelope shape: `v` matches the point/span schema
  version, lib/event are valid channel names, span phases require a non-empty
  `span_id`, point events forbid `span_id`, start/async-start forbid
  `duration_ms`, and end/async-end/error require it. `encode_event` /
  `decode_event` use `std.Json`; malformed JSON fails `std.json.Bad`.

## Design choices

Blood closures are second-class and cannot be stored in fields, and Blood has no
trait objects. Subscribers are therefore concrete handler structs implementing
the `Handler` trait, stored in a monomorphized `Bus<H>`. To mix handler kinds on
one bus, define an enum with one variant per handler and implement `Handler` for
the enum. The bus is synchronous: `emit` dispatches inline to every matching
subscriber and catches `HandlerError.Failed` per subscriber. A pull/log style is
available through `Relay` (`Bus<Relay>` records, `take_handler`/`drain`/
`replay_into` moves events) rather than through stored callbacks. Everything is
deterministic: `now_ms` is always passed explicitly, and span ids are
`"<now_ms>-<counter>"` from the bus's counter.

## Omitted (intentionally)

- `node:diagnostics_channel` and process-global channels: replaced by the
  in-process `Bus`; there is no cross-copy `globalThis` slot, capability token or
  registry singleton.
- OpenTelemetry auto-bridge (`otel/*`), `traceparent` and sampling (`EmitOptions.sample`
  closure hook is not ported; `duration_ms` is).
- Redis, queue and durable transports, delivery transports, relays across
  processes, node ids/echo suppression, roles and `define_config`/`transports`.
- The AdonisJS provider, `configure` stub, listener discovery, decorators
  (`@OnDiagnostic`), lazy listener imports, `[Listener, method]` refs, HTTP
  endpoints, React/Telescope UI and the `packages/adonis` surface.
- Async span phases: `AsyncStart`/`AsyncEnd` names and enum values exist for
  wire compatibility, but a synchronous `Span` publishes only start, end and
  error. No `async`/promise runtime exists in Blood.
- UUID event `id` (the TS envelope's optional idempotency key), context accessor
  auto-resolution of `trace_id`, registry change listeners
  (`onChannelRegistered`) and claims registry (`claimDiagnostics`).
- The source has no levels/kinds/tags, redaction, or bounded ring-buffer
  recorder; `Relay.events` is unbounded and callers can drain it. Malformed
  entries are rejected by `check_event` / `conforms` and `decode_event`.

## Tests

27 tests in `diagnostics_tests.blood`: channel naming/parsing/validation, point
envelope fields and JSON round-trip, trace id/duration options, exact/lib/event/
all/phase/channel subscriptions, unsubscribe, multiple subscribers, no-listener
cost gate, handler failure isolation, span start/end/error correlation and
durations, inactive spans, clock-underflow guard, unique span ids, relay record/
selection/drain/replay, conformance rejection cases and payload equality.

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-diagnostics
blood test --engine vm packages/artery-diagnostics
blood lint packages/artery-diagnostics
```
