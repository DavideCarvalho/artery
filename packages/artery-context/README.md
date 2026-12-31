# artery.context (Blood port)

Blood port of `@adonis-agora/context` (`packages/core/src/*.ts`) from
`adonis-context`.

Package: `artery.context` · namespace: `artery.context` · version: `0.32.0`.

The port keeps the core synchronous semantics: the per-request context value,
W3C `traceparent` parsing/formatting with upstream preservation, W3C `baggage`
encode/decode and context↔baggage mapping, the plain-JSON carrier and its
missing-trace-id invariant, pure middleware request binding, scoped current
context, and diagnostics field snapshots. IDs are deterministic functions of an
explicit `seed: u64` instead of `node:crypto` randomness so tests and workflows
are reproducible.

## Files

- `package.blood` — package manifest.
- `context.blood` — implementation (`namespace artery.context`).
- `context_tests.blood` — sibling tests (39 tests).
- `README.md` — this mapping and omissions.

## TypeScript → Blood API

### Context store and carrier

| TypeScript | Blood |
| --- | --- |
| `UserRef { type, id }` | `UserRef { type: str, id: str }` (`id` is always a string in Blood; numeric JSON ids are not coerced) |
| `ContextStore { traceId, requestId?, tenantId?, userRef?, traceparent? }` | `Context { trace_id, request_id?, tenant_id?, user_ref?, traceparent? }` |
| `ParsedTraceparent { traceId, parentId?, flags? }` | `ParsedTraceparent { trace_id: str, parent_id: Option<str>, flags: Option<str> }` |
| `ContextCarrier { traceId, tenantId?, userRef? }` | `ContextCarrier { trace_id: str, tenant_id: Option<str>, user_ref: Option<UserRef> }` |
| `Context.run(store, fn)` / `runWithContext` | `run_with<T, E>(context, f)` plus lexical `provide { Scope.With(context) } { ... }` |
| `Context.enterWith` / `enterContext` | scoped `provide { Scope.With(context) } { ... }` (lexical enter/exit) |
| `Context.get/traceId/tenantId/userRef` | `Scope.get/trace_id/request_id/tenant_id/user_ref` service reads |
| `Context.set(key, value)` / `contextWriter.set` | `Context.set_*` / `clear_*` on a value, or `Scope.set_*` / `clear_*` in a provided scope |
| `ensureTraceId` | `ensure_trace_id(cx, seed) -> Context` |

Signatures:

```blood
pub struct UserRef { pub type: str, pub id: str }
pub struct ParsedTraceparent { pub trace_id: str, pub parent_id: Option<str> = .None, pub flags: Option<str> = .None }
pub struct Context { pub trace_id: str, pub request_id: Option<str> = .None, pub tenant_id: Option<str> = .None, pub user_ref: Option<UserRef> = .None, pub traceparent: Option<ParsedTraceparent> = .None }
pub struct ContextCarrier { pub trace_id: str, pub tenant_id: Option<str> = .None, pub user_ref: Option<UserRef> = .None }
pub struct DiagnosticsFields { pub trace_id: str, pub request_id: Option<str> = .None, pub tenant_id: Option<str> = .None, pub user_ref: Option<UserRef> = .None }

pub fn Context.new(trace_id: str) -> Context
pub fn ensure_trace_id(move cx: Context, seed: u64) -> Context
pub fn Context.stamp_request_id(move cx: Context, request_id: str) -> Context
pub fn Context.stamp_tenant_id(move cx: Context, tenant_id: str) -> Context
pub fn Context.stamp_user_ref(move cx: Context, user_ref: UserRef) -> Context
pub fn Context.stamp_traceparent(move cx: Context, traceparent: ParsedTraceparent) -> Context
pub fn Context.set_request_id(mut cx: Context, request_id: str)
pub fn Context.set_tenant_id(mut cx: Context, tenant_id: str)
pub fn Context.set_user_ref(mut cx: Context, user_ref: UserRef)
pub fn Context.set_traceparent(mut cx: Context, traceparent: ParsedTraceparent)
pub fn Context.clear_request_id(mut cx: Context)
pub fn Context.clear_tenant_id(mut cx: Context)
pub fn Context.clear_user_ref(mut cx: Context)
pub fn Context.clear_traceparent(mut cx: Context)
pub fn Context.sampled(cx: Context) -> bool
pub fn Context.to_traceparent_header(cx: Context, seed: u64) -> str
pub fn Context.diagnostics_fields(cx: Context) -> DiagnosticsFields
```

### Carrier serialize / deserialize

| TypeScript | Blood |
| --- | --- |
| `Context.serialize(): ContextCarrier` | `Context.serialize(cx) -> str` (plain JSON string) |
| `Context.deserialize(carrier, fn)` | `Context.deserialize(text, seed) -> Context` and `Context.deserialize_opt(text, seed) -> Option<Context>` |
| `fromCarrier` | `Context.from_carrier(carrier, seed) -> Context` |
| default `{ traceId, tenantId, userRef }` carrier | `Context.to_carrier(cx) -> ContextCarrier` / `ContextCarrier.to_json(carrier) -> str` |

Signatures:

```blood
pub fn Context.to_carrier(cx: Context) -> ContextCarrier
pub fn Context.from_carrier(carrier: ContextCarrier, seed: u64) -> Context
pub fn ContextCarrier.to_json(carrier: ContextCarrier) -> str
pub fn ContextCarrier.from_json(text: str) -> Option<ContextCarrier>
pub fn Context.serialize(cx: Context) -> str
pub fn Context.deserialize(text: str, seed: u64) -> Context
pub fn Context.deserialize_opt(text: Option<str>, seed: u64) -> Option<Context>
```

Carrier JSON uses the TypeScript wire keys (`traceId`, `tenantId`, `userRef`
with `{ type, id }`); `request_id` and `traceparent` are process-local and
excluded. `from_json` also accepts snake_case aliases (`trace_id`, `tenant_id`,
`user_ref`, and `kind` for user-ref type); malformed JSON or a non-object root
returns `None`. A missing/empty `traceId` (or malformed carrier in `deserialize`)
synthesizes a valid deterministic trace id from `seed`.

### W3C traceparent

| TypeScript | Blood |
| --- | --- |
| `parseTraceparent(headers)` | `parse_traceparent(raw: str) -> Option<ParsedTraceparent>` |
| `extractTraceparent(headers)` | `extract_traceparent(raw: str) -> Option<str>` |
| `toTraceparent(traceId, upstream)` | `to_traceparent(trace_id, upstream, seed) -> str` |
| `randomTraceId` / `randomSpanId` | `random_trace_id(seed) -> str` / `random_span_id(seed) -> str` |
| trace-flags sampled bit | `ParsedTraceparent.sampled(tp) -> bool` / `Context.sampled(cx) -> bool` |

```blood
pub fn parse_traceparent(raw: str) -> Option<ParsedTraceparent>
pub fn extract_traceparent(raw: str) -> Option<str>
pub fn ParsedTraceparent.sampled(tp: ParsedTraceparent) -> bool
pub fn format_traceparent(trace_id: str, parent_id: str, flags: str) -> str
pub fn to_traceparent(trace_id: str, upstream: Option<ParsedTraceparent>, seed: u64) -> str
pub fn random_trace_id(seed: u64) -> str
pub fn random_span_id(seed: u64) -> str
```

Behaviour notes:

- Accepts exactly four `-`-delimited segments; version/trace/parent/flags must
  be lowercase hex with lengths 2/32/16/2 (any 2-hex version accepted, matching
  the TS regex), after trimming whitespace.
- Rejects all-zero trace id and all-zero parent span id (the task requirement;
  the TS function only explicitly rejected the all-zero trace id).
- With an upstream `ParsedTraceparent`, parent id and flags (including `00` not
  sampled) round-trip verbatim; without one, a deterministic nonzero parent span
  id is minted from `seed` and flags default to `01`.
- `random_trace_id` returns 32 lowercase hex chars; `random_span_id` returns 16;
  neither is ever all-zero, and both are deterministic per seed.

### W3C baggage and user refs

| TypeScript | Blood |
| --- | --- |
| `encodeBaggage(entries)` | `encode_baggage(entries: Map<str, str>) -> str` |
| `decodeBaggage(header)` | `decode_baggage(header: str) -> Map<str, str>`; `decode_baggage_opt(Option<str>)` |
| `encodeUserRef` / `decodeUserRef` | `encode_user_ref` / `decode_user_ref` |
| `BaggageKeyMap { tenantId?, userRef? }` | `BaggageKeyMap { tenant_id: BaggageKey, user_ref: BaggageKey }` |
| `ResolvedBaggageKeys` | `ResolvedBaggageKeys { tenant_id: Option<str>, user_ref: Option<str> }` |
| `resolveBaggageKeys` | `resolve_baggage_keys(map) -> ResolvedBaggageKeys` |
| `Context.toBaggage()` | `Context.to_baggage(cx, keys) -> Option<str>`, `Context.to_baggage_default(cx)` |
| `Context.fromBaggage(header, fn, opts)` | `Context.from_baggage(header, keys, traceparent, seed) -> Context`, `Context.from_baggage_default(header, traceparent, seed)` |

```blood
pub enum BaggageKey { Default, Custom(str), Disabled }
pub struct BaggageKeyMap { pub tenant_id: BaggageKey = BaggageKey.Default, pub user_ref: BaggageKey = BaggageKey.Default }
pub fn BaggageKeyMap.default() -> BaggageKeyMap
pub fn BaggageKeyMap.with_tenant_id(move map: BaggageKeyMap, key: BaggageKey) -> BaggageKeyMap
pub fn BaggageKeyMap.with_user_ref(move map: BaggageKeyMap, key: BaggageKey) -> BaggageKeyMap
pub fn resolve_baggage_keys(map: BaggageKeyMap) -> ResolvedBaggageKeys
pub fn percent_encode(value: str) -> str
pub fn percent_decode(value: str) -> str
pub fn encode_baggage(entries: Map<str, str>) -> str
pub fn decode_baggage(header: str) -> Map<str, str>
pub fn decode_baggage_opt(header: Option<str>) -> Map<str, str>
pub fn encode_user_ref(user_ref: UserRef) -> str
pub fn decode_user_ref(token: str) -> Option<UserRef>
pub fn Context.to_baggage(cx: Context, keys: BaggageKeyMap) -> Option<str>
pub fn Context.to_baggage_default(cx: Context) -> Option<str>
pub fn Context.from_baggage(header: str, keys: BaggageKeyMap, traceparent: Option<str>, seed: u64) -> Context
pub fn Context.from_baggage_default(header: str, traceparent: Option<str>, seed: u64) -> Context
pub fn Context.from_trusted_baggage(header: str, keys: BaggageKeyMap, traceparent: Option<str>, seed: u64) -> Context
```

Notes:

- Keys pass through verbatim; values are percent-encoded like
  `encodeURIComponent` (uppercase hex). The decoder skips empty/bare/empty-key
  members, trims whitespace, strips `;`-delimited properties, and keeps invalid
  percent-encoding/invalid UTF-8 raw. There is no hard header size limit because
  the TypeScript source does not impose one.
- `decode_user_ref` splits on the first colon (ids may contain colons), treats
  a colon-less token as `{ type: "user", id: token }`, and returns `None` for an
  empty token.
- Anybody can write a `baggage` header, so `from_baggage` takes no tenant and no
  user from it. Use `from_trusted_baggage` only for a sender the server has
  authenticated.
- Baggage carries no trace id: `from_baggage` seeds it from a valid `traceparent`
  argument when supplied, otherwise deterministically from `seed`.

### Middleware binding and diagnostics (pure)

| TypeScript | Blood |
| --- | --- |
| `ContextMiddleware.handle` (population step) | `bind_request_context(traceparent, request_id, seed)` / `bind_request_context_with_initial(...)` |
| `contextAccessor` / `diagnostics_bridge` trace source | `Scope` reads + `Context.diagnostics_fields(cx)` / `Scope.diagnostics_fields()` |

```blood
pub fn bind_request_context(traceparent: Option<str>, request_id: Option<str>, seed: u64) -> Context
pub fn bind_request_context_with_initial(traceparent: Option<str>, request_id: Option<str>, initial: Context, seed: u64) -> Context
```

`bind_request_context_with_initial` models the middleware merge order: `initial`
fields are kept, the resolved trace id and the dedicated `request_id` win when
present, and a valid upstream `traceparent` replaces the initial one because it
also seeds the trace id.

### Scoped current context

```blood
pub service Scope {
    fn get() -> Option<Context>;
    fn trace_id() -> Option<str>;
    fn request_id() -> Option<str>;
    fn tenant_id() -> Option<str>;
    fn user_ref() -> Option<UserRef>;
    fn set_request_id(request_id: str) -> ();
    fn set_tenant_id(tenant_id: str) -> ();
    fn set_user_ref(user_ref: UserRef) -> ();
    fn clear_request_id() -> ();
    fn clear_user_ref() -> ();
    fn serialize() -> Option<str>;
    fn to_baggage(keys: BaggageKeyMap) -> Option<str>;
    fn to_traceparent(seed: u64) -> Option<str>;
    fn diagnostics_fields() -> Option<DiagnosticsFields>;
}

pub layer Scope.With(move context: Context): Scope needs { artery.diagnostics.Events }
pub layer Scope.Empty: Scope needs { artery.diagnostics.Events }
pub fn run_with<T, E>(context: Context, f: Context -> T fails E) -> T needs { artery.diagnostics.Events } fails E
```

Blood has no ambient `AsyncLocalStorage`; scoping is lexical and deterministic.
Provide `Scope.With(cx)` around code that should read/mutate a context, or
`Scope.Empty` where outside-context reads return `None` and setters are no-ops.
Nested `Scope.With` blocks shadow outer scopes. `run_with` is the explicit
callback-scoped counterpart of `Context.run`; failures from the callback are
forwarded through `fails E`.

## Stamping events

Every event published inside `provide { Scope.With(context) }`, by any module,
carries the context of that moment on its envelope: `trace_id`, `request_id`,
`tenant_id`, `user_type` and `user_id`. Nothing else is needed. After
`Scope.set_user_ref`, later events carry the user.

A nested scope with a different trace is a different piece of work, so its events
never take the tenant or user of the outer one.

List the scope after the layers that read events, so they see the stamped ones:
`provide { reader, Scope.With(context) }`. Only the user's type and id are
published, never the user object, so do not use an email address as the id.

`run_with` passes the context explicitly and stamps only its own `bound` and
`released`.

## Events

Published through `artery.diagnostics.Events` (channel `artery:context:<event>`). Functions that
publish declare `needs { artery.diagnostics.Events }`; provide `Events.Silent` to ignore them.

| Event | When | Fields |
| --- | --- | --- |
| `bound` | `run_with` starts, or a `provide { Scope.With(cx) }` block is entered | `trace_id`, `request_id` if set |
| `released` | the callback returned or failed, or the block was left | `trace_id`, `request_id` as they were on entry |
| `missing` | any read through `Scope.Empty` | `read` (the operation, for example `tenant_id`) |

Setters in `Scope.Empty` publish nothing. `bind_request_context` only builds a value, so it
publishes nothing either. Tenant and user are not in the payload. Both layers need `Events`,
so provide it outside them.

## Intentionally omitted / adapted

- AdonisJS HTTP middleware class (`ContextMiddleware`) and `next()` runtime: the
  pure population step is exposed as `bind_request_context*`; hooking it into a
  framework pipeline is up to the app.
- IoC provider, `defineConfig`, config holder/`configure`/`resetConfig`,
  `getContextHttpOptions`/`setContextHttpOptions`: configuration is passed as
  explicit parameters (`BaggageKeyMap`, `seed`, `Context`) instead of a
  process-global singleton.
- `runEnrichers`, `Context.lazy`, `Context.bind` (snapshot binding): depend on
  ambient AsyncLocalStorage / open-ended ContextStore extension / closures
  stored across boundaries; use explicit builder functions and `run_with`.
- `contextWriter`/global `CONTEXT_*` symbols and blind dynamic import in
  `diagnostics_bridge.ts`: diagnostics receives plain `DiagnosticsFields`
  snapshots (`Context.diagnostics_fields` or `Scope.diagnostics_fields`).
- Lucid tenant connection (`lucid/tenant_connection.ts`): not ported.
- Testing subpath (`runWithContext` / `enterContext`): use `Scope.With` or
  `run_with` directly (and `enterContext`'s ambient persistence has no lexical
  equivalent).
- `VERSION` constant, `configure` command, and Node `randomFillSync` CSPRNG:
  replaced by deterministic `random_trace_id(seed)` / `random_span_id(seed)`.
- `UserRef.id` is `str` (not `string | number`); arbitrary module augmentation
  of the store is not supported — use the explicit fields on `Context`.

## Tests

From the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-context
blood test --engine vm packages/artery-context
blood check
blood lint packages/artery-context
```

`context_tests.blood` has 39 tests covering events, traceparent parsing/rejection,
deterministic IDs, upstream-preserving formatting, percent encoding/decoding,
baggage round-trips and tolerance, user-ref tokens, baggage key maps, context
builders/setters/clearers, carrier JSON (including aliases, malformed input and
missing-trace-id synthesis), `ensure_trace_id`, `Scope.With`/`Scope.Empty` and
nested shadowing, `run_with` (including failure forwarding), pure middleware
binding and diagnostics fields.
