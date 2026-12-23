# artery.limiter

Limits that every process shares and that survive a restart: [`artery.state`](../artery-state).

Blood port of `@adonisjs/limiter` (and the `rate-limiter-flexible` memory
semantics it wraps).

Source: `limiter` (`src/limiter.ts`,
`src/limiter_manager.ts`, `src/multi_limiter.ts`, `src/response.ts`,
`src/types.ts`, `src/stores/memory.ts`, `src/stores/bridge.ts`, `src/errors.ts`)
and `node_modules/rate-limiter-flexible/lib/{RateLimiterMemory.js,
RateLimiterAbstract.js,component/MemoryStorage/MemoryStorage.js}`.

## Ported API

| TypeScript / rate-limiter-flexible | Blood |
| --- | --- |
| `LimiterResponse` (`availableIn` seconds) | `LimiterResponse { limit, remaining, consumed, available_in }` with `is_blocked()`, `to_json()` |
| `LimiterMemoryStore` (`consume/increment/decrement/get/delete/clear`) | `MemoryStore.{new,consume,increment,decrement,get,delete,reset,clear}` |
| `Limiter` helpers (`remaining/availableIn/isBlocked/block/set/attempt/penalize`) | `MemoryStore.{remaining,available_in,is_blocked,block,set,attempt,penalize}` |
| `LimiterManager` | `LimiterManager.{new,use,consume,get,increment,decrement,block,set,delete,remaining,available_in,is_blocked,reset,clear,multi}` |
| `MultiLimiter` (`consume/get/increment/decrement/set/delete/attempt`) | `MultiLimiter.{new,consume,consume_all,get,increment,decrement,set,delete,attempt,specs,len}` |
| `E_TOO_MANY_REQUESTS` / rate-limit error | `RateLimitExceeded { response }` / `LimiterError.{UnknownLimiter,RateLimited,EmptyMultiLimiter}` |
| `LimiterManager` `use()` view | `manager.use(name?) -> view MemoryStore` |

All durations are milliseconds (`Config { requests, duration_ms,
block_duration_ms, key_prefix }`), and every operation takes an explicit
`now_ms: u64` instead of reading a clock. `LimiterResponse.available_in` stays in
seconds, rounded up (`ceil(ms / 1000)`), to match TypeScript.

## Public signatures

```blood
pub struct LimiterResponse { pub limit: u64, pub remaining: u64, pub consumed: u64, pub available_in: u64 }
pub struct RateLimitExceeded { pub response: LimiterResponse }
pub enum LimiterError { UnknownLimiter { name: str }, RateLimited { response: LimiterResponse }, EmptyMultiLimiter }
pub enum PenalizeOutcome<T> { Succeeded(T), Failed, Exhausted(LimiterResponse) }
pub struct Config { pub requests: u64, pub duration_ms: u64, pub block_duration_ms: Option<u64> = .None, pub key_prefix: str = "rlflx" }
pub struct MultiSpec { pub key: str, pub name: Option<str> = .None }
pub struct LimiterManager { ... }
pub struct MultiLimiter { ... }

pub fn LimiterResponse.is_blocked(r: LimiterResponse) -> bool
pub fn LimiterResponse.to_json(r: LimiterResponse) -> str
pub fn LimiterError.rate_limit_response(e: LimiterError) -> Option<LimiterResponse>

pub fn MemoryStore.new(config: Config) -> MemoryStore
pub fn MemoryStore.consume(mut s: MemoryStore, key: str, points: u64, now_ms: u64) -> Result<LimiterResponse, RateLimitExceeded>
pub fn MemoryStore.increment(mut s: MemoryStore, key: str, points: u64, now_ms: u64) -> LimiterResponse
pub fn MemoryStore.decrement(mut s: MemoryStore, key: str, points: u64, now_ms: u64) -> LimiterResponse
pub fn MemoryStore.get(s: MemoryStore, key: str, now_ms: u64) -> Option<LimiterResponse>
pub fn MemoryStore.delete(mut s: MemoryStore, key: str, now_ms: u64) -> bool
pub fn MemoryStore.reset(mut s: MemoryStore)
pub fn MemoryStore.clear(mut s: MemoryStore)
pub fn MemoryStore.block(mut s: MemoryStore, key: str, duration_ms: u64, now_ms: u64) -> LimiterResponse
pub fn MemoryStore.set(mut s: MemoryStore, key: str, consumed: u64, duration_ms: Option<u64>, now_ms: u64) -> LimiterResponse
pub fn MemoryStore.remaining(s: MemoryStore, key: str, now_ms: u64) -> u64
pub fn MemoryStore.available_in(s: MemoryStore, key: str, now_ms: u64) -> u64
pub fn MemoryStore.is_blocked(s: MemoryStore, key: str, now_ms: u64) -> bool
pub fn MemoryStore.attempt<T>(mut s: MemoryStore, key: str, points: u64, now_ms: u64, f: () -> T) -> Option<T>
pub fn MemoryStore.penalize<T>(mut s: MemoryStore, key: str, points: u64, now_ms: u64, f: () -> Option<T>) -> PenalizeOutcome<T>

pub fn LimiterManager.new(default_name: str, configs: Map<str, Config>) -> LimiterManager fails { LimiterError }
pub fn LimiterManager.use(m: LimiterManager, name: Option<str>) -> view MemoryStore from { m } fails { LimiterError }
pub fn LimiterManager.consume(mut m: LimiterManager, name: Option<str>, key: str, points: u64, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn LimiterManager.get(m: LimiterManager, name: Option<str>, key: str, now_ms: u64) -> Result<Option<LimiterResponse>, LimiterError>
pub fn LimiterManager.increment(mut m: LimiterManager, name: Option<str>, key: str, points: u64, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn LimiterManager.decrement(mut m: LimiterManager, name: Option<str>, key: str, points: u64, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn LimiterManager.block(mut m: LimiterManager, name: Option<str>, key: str, duration_ms: u64, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn LimiterManager.set(mut m: LimiterManager, name: Option<str>, key: str, consumed: u64, duration_ms: Option<u64>, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn LimiterManager.delete(mut m: LimiterManager, name: Option<str>, key: str, now_ms: u64) -> Result<bool, LimiterError>
pub fn LimiterManager.remaining(m: LimiterManager, name: Option<str>, key: str, now_ms: u64) -> Result<u64, LimiterError>
pub fn LimiterManager.available_in(m: LimiterManager, name: Option<str>, key: str, now_ms: u64) -> Result<u64, LimiterError>
pub fn LimiterManager.is_blocked(m: LimiterManager, name: Option<str>, key: str, now_ms: u64) -> Result<bool, LimiterError>
pub fn LimiterManager.reset(mut m: LimiterManager, name: Option<str>) -> () fails { LimiterError }
pub fn LimiterManager.clear(mut m: LimiterManager)
pub fn LimiterManager.multi(m: LimiterManager, specs: Vec<MultiSpec>) -> MultiLimiter fails { LimiterError }

pub fn MultiLimiter.new(move entries: Vec<MultiSpec>) -> MultiLimiter fails { LimiterError }
pub fn MultiLimiter.consume_all(mut ml: MultiLimiter, mut manager: LimiterManager, now_ms: u64) -> Result<Vec<LimiterResponse>, LimiterError>
pub fn MultiLimiter.consume(mut ml: MultiLimiter, mut manager: LimiterManager, now_ms: u64) -> Result<LimiterResponse, LimiterError>
pub fn MultiLimiter.get(ml: MultiLimiter, manager: LimiterManager, now_ms: u64) -> Result<Vec<Option<LimiterResponse>>, LimiterError>
pub fn MultiLimiter.increment(mut ml: MultiLimiter, mut manager: LimiterManager, points: u64, now_ms: u64) -> Result<Vec<LimiterResponse>, LimiterError>
pub fn MultiLimiter.decrement(mut ml: MultiLimiter, mut manager: LimiterManager, points: u64, now_ms: u64) -> Result<Vec<LimiterResponse>, LimiterError>
pub fn MultiLimiter.set(mut ml: MultiLimiter, mut manager: LimiterManager, consumed: u64, duration_ms: Option<u64>, now_ms: u64) -> Result<Vec<LimiterResponse>, LimiterError>
pub fn MultiLimiter.delete(mut ml: MultiLimiter, mut manager: LimiterManager, now_ms: u64) -> Result<Vec<bool>, LimiterError>
pub fn MultiLimiter.attempt<T>(mut ml: MultiLimiter, mut manager: LimiterManager, now_ms: u64, f: () -> T) -> Result<Option<T>, LimiterError>
pub fn MultiLimiter.len(ml: MultiLimiter) -> u64
pub fn MultiLimiter.specs(ml: MultiLimiter) -> Vec<MultiSpec>

pub fn parse_duration_ms(text: str) -> Option<u64>
```

## Events

Published through `artery.diagnostics.Events` (channel `artery:limiter:<event>`). Functions that
publish declare `needs { artery.diagnostics.Events }`; provide `Events.Silent` to ignore them.

| Event | When | Fields |
| --- | --- | --- |
| `allowed` | a consume stayed within the limit | `key`, `limit`, `remaining`, `consumed`, `available_in` |
| `blocked` | a consume exceeded the limit, `attempt` or `penalize` refused to run, or `block` was called | same as `allowed` |
| `penalized` | `increment`, or `penalize` after a failure | same as `allowed` |
| `reset` | `delete` removed a live key, or `reset`/`clear` emptied a limiter | `key` (only for `delete`) |

Events from a `LimiterManager` (and `MultiLimiter`) also carry `limiter`, the limiter name.
The key is published as given, so do not build keys from secrets. `penalize` publishes
`penalized` and then `blocked` when the failure reaches the limit and blocks the key, and
`reset` when a success clears a live key. `decrement` and `set` publish nothing. `reset` and
`clear` take no clock, so their events have no timestamp.

## Behaviour notes

- Fixed window from the first request (`expires_at = now_ms + duration_ms`); a
  `duration_ms` of `0` means the entry never expires.
- `consume` blocks on the first overflow only (`consumed <= requests + points`)
  by replacing the expiry with `now_ms + block_duration_ms`; later overflows
  keep the existing expiry.
- `increment` is a penalty: no limit check, no failure, no blocking.
- `decrement` is a reward: clamped at zero; a missing key is created with zero
  consumed points for the configured window; `0` points defaults to `1`.
- `block` stores `consumed = requests + 1`; `set` overwrites consumed points and
  recomputes `remaining`.
- `key_prefix` defaults to `"rlflx"` and produces `prefix:key` (or `key` when
  empty).
- Zero `points` in `consume`/`increment`/`decrement` defaults to `1`, matching
  the TypeScript store bridge. Negative amounts are not representable (`u64`).
- `attempt` keeps the TypeScript pre-check (`consumed > limit` skips without
  consuming) so blocking still triggers when `consumed == limit`.
- `penalize` returns `PenalizeOutcome`: `.Some` deletes the key, `.None`
  increments and blocks at the limit, and an already exhausted key returns
  `.Exhausted(response)` without running the callback.
- `MultiLimiter` shares manager state by receiving `manager` on each call. Its
  `consume` runs `consume_all` and returns the tightest response (smallest
  `remaining`, tie-broken by largest `available_in`). There is no rollback when
  a later entry fails, matching TypeScript.
- `parse_duration_ms` accepts compact (`ms`, `s`, `m`, `h`, `d`) and long
  lowercase units, optional spaces, and bare numbers as seconds; overflow and
  malformed input return `None`.

## Omitted

- Redis and database stores (only the in-memory fixed-window store is ported).
- HTTP limiter service, middleware, `ThrottleException`, IoC provider,
  `define_config` / `configure`, and request-header key resolvers.
- `execEvenly` and other `rate-limiter-flexible` options beyond requests,
  duration, block duration and key prefix.
- `inMemoryBlockOnConsumed` / `inMemoryBlockDuration`: ignored by the
  TypeScript memory store as well.
- Async/`Promise` return types: all operations are synchronous.

## Tests

```sh
blood test packages/artery-limiter
blood test --engine vm packages/artery-limiter
```
