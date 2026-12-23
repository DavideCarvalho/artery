# artery.resilience

Blood port of `@adonis-agora/resilience` (Adonis Agora). Synchronous, deterministic
resilience policies: timeout, retry with backoff/jitter/predicates, circuit breaker
(state machine + in-memory store), bulkhead concurrency limits, fallback, failover,
outer-to-inner wrap composition, typed errors, events, metrics and a named-policy
registry with no framework binding.

- Package: `artery.resilience` (`package.blood`, version `0.4.0`)
- Namespace: `artery.resilience`
- Implementation: `resilience.blood`
- Tests: `resilience_tests.blood`

## Source

Ported from `/home/dudousxd/personal/oss/adonis/adonis-resilience/packages/core/src`:

- `errors.ts`, `events.ts`, `policy.ts`, `resilience_service.ts`, `clock.ts`
- `policies/retry.ts`, `policies/timeout.ts`, `policies/circuit_breaker.ts`,
  `policies/failover.ts`, `policies/wrap.ts`
- `breaker/state_machine.ts`, `breaker/in_memory_store.ts`, `breaker/store_contract.ts`,
  `breaker/types.ts`

Seed-determinism and injected time are kept; real sleeping, async/abort plumbing and
infrastructure transports are D8/D9 scope and are listed under **Omissions** below.

## Public API

```blood
namespace artery.resilience

// Errors
pub struct TargetFailure { pub target: str, pub index: u64, pub error: str }

@derive(Eq, Show)
pub enum ResilienceError {
    Timeout { ms: u64, elapsed_ms: u64 }
    Operation { message: str }
    RetriesExhausted { attempts: u64, errors: Vec<str>, last: str }
    BrokenCircuit { key: str }
    FailoverFailed { errors: Vec<TargetFailure>, last: str }
    NoTargets
    BulkheadFull { key: str, max_concurrent: u64 }
    FallbackFailed { cause: str, fallback: str }
    UnknownPolicy { name: str }
}
pub fn ResilienceError.message(e: ResilienceError) -> str

// Events and metrics
@derive(Copy, Eq, Show)
pub enum EventKind {
    CircuitOpened, CircuitClosed, CircuitHalfOpen, ShortCircuited,
    Timeout, Retry, BulkheadRejected, Fallback, FallbackFailed
}
@derive(Eq, Show)
pub struct Event {
    pub kind: EventKind, pub key: str = "", pub attempt: u64 = 0,
    pub delay_ms: u64 = 0, pub ms: u64 = 0, pub elapsed_ms: u64 = 0,
    pub index: u64 = 0, pub target: str = "", pub error: str = ""
}
@derive(Eq, Show)
pub struct EventLog { pub events: Vec<Event> }
pub fn EventLog.new() -> EventLog
pub fn EventLog.push(mut l: EventLog, event: Event)
pub fn EventLog.clear(mut l: EventLog)

@derive(Eq, Show)
pub struct Metrics {
    pub executions: u64 = 0, pub successes: u64 = 0, pub failures: u64 = 0,
    pub retries: u64 = 0, pub timeouts: u64 = 0, pub short_circuited: u64 = 0,
    pub circuit_opened: u64 = 0, pub circuit_closed: u64 = 0,
    pub failovers: u64 = 0, pub bulkhead_rejected: u64 = 0, pub fallbacks: u64 = 0
}

// Circuit breaker state machine (pure)
@derive(Copy, Eq, Show)
pub enum CircuitStatus { Closed, Open, HalfOpen }
@derive(Copy, Eq, Show)
pub struct BreakerConfig { pub threshold: u64, pub cooldown_ms: u64, pub half_open_max: u64 = 1 }
pub fn BreakerConfig.new(threshold: u64, cooldown_ms: u64) -> BreakerConfig
@derive(Copy, Eq, Show)
pub struct CircuitState { pub status: CircuitStatus, pub failures: u64, pub open_until: u64, pub probes: u64 }
pub const INITIAL_CIRCUIT_STATE: CircuitState
@derive(Copy, Eq, Show)
pub struct Admission { pub allow: bool, pub probe: bool, pub status: CircuitStatus }
@derive(Copy, Eq, Show)
pub struct AdmitResult { pub state: CircuitState, pub admission: Admission }
@derive(Copy, Eq, Show)
pub struct RecordResult { pub state: CircuitState, pub status: CircuitStatus }
pub fn compute_admit(prev: CircuitState, cfg: BreakerConfig, now_ms: u64) -> AdmitResult
@derive(Copy, Eq, Show)
pub enum CircuitOutcome { Success, Failure, ProbeSuccess, ProbeFailure }
pub fn compute_record(prev: CircuitState, cfg: BreakerConfig, outcome: CircuitOutcome, now_ms: u64) -> RecordResult

// Circuit breaker store contract + in-memory implementation
@derive(Copy, Eq, Show)
pub struct CircuitSnapshot { pub status: CircuitStatus, pub failures: u64, pub open_until: Option<u64> }
@derive(Copy, Eq, Show)
pub struct InMemoryStoreOptions { pub max_entries: u64 = 0, pub ttl_ms: u64 = 0 }
pub struct InMemoryStore { /* entries, max_entries, ttl_ms */ }
pub fn InMemoryStore.new() -> InMemoryStore
pub fn InMemoryStore.with_options(opts: InMemoryStoreOptions) -> InMemoryStore
pub fn InMemoryStore.admit(mut s: InMemoryStore, key: str, cfg: BreakerConfig, now_ms: u64) -> Admission
pub fn InMemoryStore.record(mut s: InMemoryStore, key: str, cfg: BreakerConfig, outcome: CircuitOutcome, now_ms: u64) -> CircuitStatus
pub fn InMemoryStore.snapshot(mut s: InMemoryStore, key: str, now_ms: u64) -> CircuitSnapshot
pub fn InMemoryStore.reset(mut s: InMemoryStore, key: str)

// Bulkhead store
pub struct BulkheadStore { /* active permits per key */ }
pub fn BulkheadStore.new() -> BulkheadStore
pub fn BulkheadStore.try_acquire(mut b: BulkheadStore, key: str, max_concurrent: u64) -> bool
pub fn BulkheadStore.release(mut b: BulkheadStore, key: str)
pub fn BulkheadStore.active_count(b: BulkheadStore, key: str) -> u64

// State threaded through execution
pub struct State { pub circuits: InMemoryStore, pub bulkheads: BulkheadStore, pub metrics: Metrics }
pub fn State.new() -> State

// Backoff
@derive(Copy, Eq, Show)
pub enum Jitter { None, Equal { seed: u64 } }
@derive(Copy, Eq, Show)
pub enum Backoff {
    None,
    Fixed { delay_ms: u64 },
    Linear { base_ms: u64, increment_ms: u64, max_ms: Option<u64> },
    Exponential { base_ms: u64, factor: u64, max_ms: Option<u64>, jitter: Jitter }
}
pub fn fixed_backoff(delay_ms: u64) -> Backoff
pub fn linear_backoff(base_ms: u64, increment_ms: u64, max_ms: Option<u64>) -> Backoff
pub fn exponential_backoff(base_ms: u64, factor: u64, max_ms: Option<u64>) -> Backoff
pub fn exponential_with_jitter(base_ms: u64, factor: u64, max_ms: Option<u64>, seed: u64) -> Backoff
pub fn Backoff.delay(b: Backoff, attempt: u64) -> u64
pub fn Backoff.schedule(b: Backoff, attempts: u64) -> Vec<u64>

// Policies
@derive(Copy, Eq, Show)
pub enum RetryOn { All, Operation, Timeout, BrokenCircuit, Never }
pub fn RetryOn.matches(on: RetryOn, err: ResilienceError) -> bool
@derive(Eq, Show)
pub enum Policy {
    Noop,
    Timeout { ms: u64 },
    Retry { attempts: u64, backoff: Backoff, retry_on: RetryOn },
    CircuitBreaker { key: str, threshold: u64, cooldown_ms: u64, half_open_max: u64 },
    Bulkhead { key: str, max_concurrent: u64 },
    Wrap { policies: Vec<Policy> }
}
pub fn timeout(ms: u64) -> Policy
pub fn retry(attempts: u64, backoff: Backoff) -> Policy
pub fn retry_on(attempts: u64, backoff: Backoff, on: RetryOn) -> Policy
pub fn circuit_breaker(key: str, threshold: u64, cooldown_ms: u64, half_open_max: u64) -> Policy
pub fn bulkhead(key: str, max_concurrent: u64) -> Policy
pub fn wrap(policies: Vec<Policy>) -> Policy

// Execution
pub fn execute<T, E: Show>(
    policy: Policy, mut state: State, clock: () -> u64,
    op: () -> Result<T, E>, on_event: Event -> (),
) -> T fails { ResilienceError }

pub fn execute_log<T, E: Show>(
    policy: Policy, mut state: State, clock: () -> u64,
    op: () -> Result<T, E>, mut log: EventLog,
) -> T fails { ResilienceError }

pub fn execute_with_fallback<T, E: Show>(
    policy: Policy, mut state: State, clock: () -> u64,
    op: () -> Result<T, E>, fallback: () -> Result<T, E>,
    on_event: Event -> (),
) -> T fails { ResilienceError }

pub fn failover<T, E: Show>(
    mut state: State, clock: () -> u64, targets: [str],
    run: str -> Result<T, E>, policy_for: str -> Policy,
    on_event: Event -> (),
) -> T fails { ResilienceError }

// Named-policy registry
pub struct Service { /* state, policies */ }
pub fn Service.new() -> Service
pub fn Service.register(mut s: Service, name: str, policy: Policy)
pub fn Service.run<T, E: Show>(mut s: Service, name: str, clock: () -> u64,
    op: () -> Result<T, E>, on_event: Event -> ()) -> T fails { ResilienceError }
pub fn Service.run_log<T, E: Show>(mut s: Service, name: str, clock: () -> u64,
    op: () -> Result<T, E>, mut log: EventLog) -> T fails { ResilienceError }
pub fn Service.failover_run<T, E: Show>(mut s: Service, clock: () -> u64, targets: [str],
    run: str -> Result<T, E>, policy_for: str -> Policy, on_event: Event -> ()) -> T fails { ResilienceError }
pub fn Service.circuit_snapshot(mut s: Service, key: str, now_ms: u64) -> CircuitSnapshot
pub fn Service.circuit_reset(mut s: Service, key: str)
pub fn Service.metrics(s: Service) -> Metrics
```

## Usage

```blood
use artery.resilience

let state = State.new()
let policy = wrap([
    timeout(500),
    retry(3, exponential_with_jitter(100, 2, .Some(2000), 42)),
])

let value: u64 = execute<u64, str>(
    policy,
    mut state,
    { => now_ms() }, // caller-supplied clock; no wall clock or sleeping inside
    { () -> Result<u64, str> => fetch_remote() },
    { event => log_event(event) },
)?
```

`execute_log` / `Service.run_log` collect the same events into an `EventLog` without a
custom sink. `Service` registers named policies and exposes circuit snapshot/reset and
accumulated metrics.

## Semantics

- **Policies are values.** `timeout`, `retry`, `retry_on`, `circuit_breaker`, `bulkhead`
  and `wrap` build `Policy` values. `execute` flattens nested `Wrap` lists and interprets
  them outer to inner. `wrap([A, B])` means `A` wraps `B`.
- **Timeouts** read the injected `clock()` once before and once after the synchronous
  operation. If `elapsed > ms`, the result is discarded and `ResilienceError.Timeout
  { ms, elapsed_ms }` is raised with a `Timeout` event. Nothing is preempted.
- **Retry** runs up to `attempts` calls. Between failures it computes a backoff delay
  (`fixed`, `linear`, `exponential` with optional cap, or equal jitter seeded by `seed`
  for repeatable tests), emits `Retry` with the delay and error message, and continues.
  On exhaustion it raises `RetriesExhausted { attempts, errors, last }`. `retry_on`
  filters which error classes are retried (`All`, `Operation`, `Timeout`,
  `BrokenCircuit`, `Never`); non-matching errors propagate immediately.
- **Circuit breaker** has three states: `Closed`, `Open`, `HalfOpen`. Failures are
  counted per key; at `threshold` the circuit opens for `cooldown_ms`. While open,
  calls fail fast with `BrokenCircuit` and a `ShortCircuited` event. Once now >=
  `open_until`, `admit` moves the circuit to `HalfOpen` and hands out up to
  `half_open_max` probes; a successful probe closes the circuit and resets failures, a
  failed probe reopens it and restarts the cooldown. `InMemoryStore` persists state,
  emits ordered `CircuitOpened` / `CircuitHalfOpen` / `CircuitClosed` events through the
  policy, and supports optional LRU (`max_entries`) and lazy TTL (`ttl_ms`) bounds.
  `store.admit`, `store.record`, `store.snapshot`, `store.reset` are the store contract
  methods; `compute_admit` and `compute_record` expose the pure state machine for a
  different store backend.
- **Bulkhead** limits in-flight calls per key to `max_concurrent`. A full bulkhead
  immediately fails with `BulkheadFull` and emits `BulkheadRejected`; permits are
  released when the wrapped call returns, succeeds or fails.
- **Fallback** (`execute_with_fallback`) runs the fallback only when the
  primary policy raises; it emits `Fallback` and `FallbackFailed` events and returns
  `FallbackFailed { cause, fallback }` when both fail.
- **Failover** runs targets in order through their per-target policy. The first success
  wins; every failure is recorded as a `TargetFailure { target, index, error }` plus a
  `Failover` event. Empty targets fail with `NoTargets`; all failures raise
  `FailoverFailed { errors, last }`.
- **Events** mirror `events.ts` (`Opened`, `HalfOpen`, `Closed`, `ShortCircuited`,
  `Timeout`, `Retry`, `BulkheadRejected`, `Fallback`, `FallbackFailed`) and include
  the same identifying fields, though unused fields default to zero/empty values.
- **Metrics** accumulate on `State.metrics` across executions and are surfaced with
  `Service.metrics()`.
- **Errors** are the typed `ResilienceError` enum. Operation closures return
  `Result<T, E>` with `E: Show`; operation failures are converted to
  `ResilienceError.Operation { message: show(e) }` before policy handling.

## Design choices and deviations

1. **Operations return `Result<T, E>` instead of forwarded `fails E` closures.**
   Blood closures are second-class and a closure cannot catch a forwarded `fails E`
   failure row from an inner callback (the compiler rejects `try { op()? } catch` / `op()
   catch` inside a function taking `() -> T fails E`). Modeling operations as
   `() -> Result<T, E>` with `E: Show` lets policies observe, retry, short-circuit and
   wrap errors while keeping typed `ResilienceError` failures. Operation errors become
   `ResilienceError.Operation { message }`, and retry records `show(e)` strings.
2. **Injected clock callback, no real sleeping.** `Time` is `clock: () -> u64` (logical
   ms). Timeout measures elapsed clock reads around a synchronous operation; retry
   delays are computed and emitted in events but never slept. This keeps tests fully
   deterministic and portable across native/VM engines.
3. **Explicit state threading.** Rather than closures capturing a breaker store, one
   `State` value carries `InMemoryStore`, `BulkheadStore` and `Metrics`. Policy values
   are stateless configuration; `execute` takes `mut state`. `Service` owns a `State`
   plus a policy map.
4. **Event sink callback.** Every execution entry point takes `Event -> ()`; `EventLog`
   and the `*_log` helpers provide an in-memory collector. Event construction clones
   owned strings; `EventLog.push` clones the event.
5. **Jitter is seed-deterministic.** `exponential_with_jitter(..., seed)` uses a
   SplitMix64-style mixer over `(base_delay, attempt, seed)` to produce equal jitter in
   the 50%–100% band, then applies `max_ms`. `Jitter.None` / `exponential_backoff` is
   fully deterministic and unjittered. There is no OS randomness.
6. **Registry method names.** `Service.run`, `Service.run_log` and
   `Service.failover_run` avoid colliding with the free functions `execute` and
   `failover` in Bare-name resolution.
7. **`half_open_max` is explicit where configurable.** `BreakerConfig.half_open_max`
   defaults to 1 (matching TS); `circuit_breaker(key, threshold, cooldown_ms,
   half_open_max)` takes the probe limit explicitly.

## Omissions (out of scope for this port)

- AdonisJS IoC container/provider/config (`config/resilience.ts`, `define_config`),
  `@adonisjs/fold` bindings, decorators (`@resilient`), and application service wiring.
- Durable/transports: Redis and Redis-Lua circuit stores, Lucid/SQL store, database
  migrations, and factory store resolution.
- Adonis diagnostics/Telescope hooks and `EventEmitter2` integration; this port exposes
  only the plain `Event -> ()` sink and `EventLog`.
- Real async cancellation/abort signals and true concurrent preemption. Blood execution
  here is synchronous; timeout/bulkhead/fallback semantics are deterministic logical
  models (e.g., bulkhead permits are tracked per `BulkheadStore` key across synchronous
  frames).
- Real-time sleeping between retries, wall-clock/date time sources beyond the injected
  clock, logging, and telemetry/metrics backend export.
- The `testing.ts` helpers and TypeScript-specific options (e.g. function overloads,
  promises, AbortSignal) are not carried over.

## Events

Published with lib `resilience` through the `Events` service of `artery.diagnostics`.
`execute`, `execute_log`, `execute_with_fallback`, `failover`, `Service.run`,
`Service.run_log` and `Service.failover_run` declare
`needs { artery.diagnostics.Events }`.

| Event | When | Fields |
| --- | --- | --- |
| `retry` | An attempt failed and another one follows | `attempt`, `delay_ms`, `error` |
| `breaker_opened` | A recorded failure left the circuit open | `key` |
| `breaker_half_open` | A probe was let through | `key` |
| `breaker_closed` | A probe succeeded and the circuit closed | `key` |
| `timeout` | An operation used up its budget | `ms`, `elapsed_ms` |
| `fallback` | The fallback produced the result | `cause` |

`error` and `cause` name the error variant (`operation`, `timeout`, ...). The
error text comes from the operation and may hold secrets, so it is not
published. `retry` and `fallback` carry no time of their own: reading the clock
again would change what the caller's `clock` returns.

The `on_event` callback and `EventLog` of this package work as before and still
report the outcomes that have no published event: `ShortCircuited`, `Failover`,
`BulkheadRejected` and `FallbackFailed`. The callback's `Fallback` fires before
the fallback runs; the published `fallback` only after it succeeded.

## Tests

`resilience_tests.blood` contains 47 tests covering:

- timeout under/over budget with an injected clock, timeout events/metrics and fast
  operation error propagation;
- retry first-attempt success, nth-attempt success, exhaustion with attempts/errors/last,
  zero attempts, fixed/linear/exponential caps, schedule, deterministic equal jitter,
  `RetryOn` predicates;
- circuit opening at threshold, short-circuit during cooldown, exact event sequence,
  half-open probe success/failure, failure reset on success, per-key isolation, shared
  key state, store contract (`admit`/`record`/`snapshot`/`reset`), pure state machine
  transitions, `half_open_max`, LRU eviction and lazy TTL expiry;
- failover first success, all-target ordered errors, empty targets, per-target circuit
  policy;
- fallback runs only on failure, skipped on success, both-fail error/events;
- bulkhead store limits, policy rejection and permit release on success/failure;
- wrap empty, outer timeout around retry, retry around timeout, retry around breaker,
  breaker around retry;
- service registry run/log/unknown policy/circuit snapshot/reset/failover and
  accumulated metrics.

Run from the repository root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check packages/artery-resilience
blood test packages/artery-resilience
blood test --engine vm packages/artery-resilience
blood lint packages/artery-resilience
```

In an isolated workspace (when concurrent workspace packages are mid-edit):

```sh
mkdir -p /tmp/verify-artery-resilience/packages
cp -r packages/artery-resilience /tmp/verify-artery-resilience/packages/
printf 'Workspace { members: ["packages/*"] }\n' > /tmp/verify-artery-resilience/workspace.blood
cd /tmp/verify-artery-resilience
blood check packages/artery-resilience
blood test packages/artery-resilience
blood test --engine vm packages/artery-resilience
blood lint packages/artery-resilience
```

Last verified status: `blood check` ok; 47/47 tests passed on native, 43 on the VM (the 4 event tests need native);
`blood lint` reported 0 findings; no `dbg(...)` calls and no `let mut` in the package.
