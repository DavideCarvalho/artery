# artery.session

Sessions that every process shares and that survive a restart: [`artery.state`](../artery-state).

A Blood 0.0.22 port of the session core from [`@adonisjs/session`](https://github.com/adonisjs/session) (v7 / current TypeScript source).

It implements the values store, the flash lifecycle (`__flash__` bucket), the `Session` object, a synchronous `MemoryStore`, the `SessionManager`, and the cookie/payload codecs. It is synchronous and pure: every time-sensitive operation takes an explicit `now_ms: u64`; nothing reads the wall clock.

```blood
namespace artery.session
```

## Files

- `package.blood` — package manifest (`name: "artery.session"`, `version: "0.21.1"`).
- `session.blood` — implementation, all public types and helpers under `namespace artery.session`.
- `session_tests.blood` — 47 end-to-end tests (`blood test packages/artery-session`).
- `README.md` — this document.

## Quick example

```blood
let m = SessionManager.with_ttl(120_000) // 2 minute idle TTL

// Request 1
let s = m.create(1_000)                  // id "sess_1", expires_at = 121_000
s.put("username", json_str("virk"))?
s.flash("status", json_str("Profile saved"))?
let c = m.save(mut s, 1_000)             // SessionCommit { action: .Written, ... }

// Request 2
let next = m.load(c.id, 1_001) ?? Session.create("missing")
assert next.get("username", json_null())? == json_str("virk")
assert next.flash_get("status", json_null()) == json_str("Profile saved")
```

## Public API

`Session.restore(id, data, ttl_ms)` builds the session of a request from a store outside this
package.

All items are exported from `namespace artery.session`.

### Types

```blood
pub enum SessionError {
    NotReady,            // reading/writing an uninitiated session
    NotMutable,          // mutating a readonly session
    NotANumber,          // increment/decrement on a non-numeric value
    Overflow,            // i64 overflow in increment/decrement
    TaggingNotSupported,
    MalformedCookie,
    CookieExpired,
    MalformedRecord,
}

pub enum CommitAction { None, Discarded, Touched, Written, Migrated }

pub struct SessionRecord { pub data: Map<str, std.json.Value>, pub expires_at: Option<u64> }
pub struct SessionCommit {
    pub action: CommitAction,
    pub id: str,
    pub previous_id: Option<str>,
    pub data: Map<str, std.json.Value>,
    pub expires_at: Option<u64>,
}

pub struct TaggedSession { pub id: str, pub data: Map<str, std.json.Value> }

pub struct SessionConfig {
    pub cookie_name: str,      // default "adonis_session"
    pub ttl_ms: Option<u64>,   // default .None (no expiry)
    pub flash_key: str,        // default "__flash__"
}
```

### JSON helpers

Session data is stored as `std.json.Value` inside ordered `Map<str, std.json.Value>` maps.

```blood
pub fn json_null() -> std.json.Value
pub fn json_bool(value: bool) -> std.json.Value
pub fn json_u64(value: u64) -> std.json.Value
pub fn json_i64(value: i64) -> std.json.Value
pub fn json_f64(value: f64) -> std.json.Value
pub fn json_str(value: str) -> std.json.Value
pub fn json_list(items: Vec<std.json.Value>) -> std.json.Value
pub fn json_object(entries: Vec<(str, std.json.Value)>) -> std.json.Value
pub fn map_to_object(m: Map<str, std.json.Value>) -> std.json.Value
pub fn object_to_map(v: std.json.Value) -> Option<Map<str, std.json.Value>>
```

### ValuesStore

Port of `src/values_store.ts`. Dotted keys (`"user.username"`) walk/merge nested objects; bracket/array paths are not supported (documented deviation).

```blood
pub fn ValuesStore.new() -> ValuesStore
pub fn ValuesStore.from_map(values: Map<str, std.json.Value>) -> ValuesStore
pub fn ValuesStore.from_json(text: str) -> ValuesStore fails { SessionError }

pub fn ValuesStore.is_empty(s: ValuesStore) -> bool
pub fn ValuesStore.has_been_modified(s: ValuesStore) -> bool
pub fn ValuesStore.all(s: ValuesStore) -> Map<str, std.json.Value>
pub fn ValuesStore.to_object(s: ValuesStore) -> Map<str, std.json.Value>
pub fn ValuesStore.to_json_map(s: ValuesStore) -> Map<str, std.json.Value>
pub fn ValuesStore.to_string(s: ValuesStore) -> str

pub fn ValuesStore.get(s: ValuesStore, key: str, default: std.json.Value) -> std.json.Value
pub fn ValuesStore.get_option(s: ValuesStore, key: str) -> Option<std.json.Value>
pub fn ValuesStore.has(s: ValuesStore, key: str) -> bool
pub fn ValuesStore.has_with_array_check(s: ValuesStore, key: str, check_arrays_length: bool) -> bool
pub fn ValuesStore.contains_key(s: ValuesStore, key: str) -> bool

pub fn ValuesStore.set(mut s: ValuesStore, key: str, value: std.json.Value)
pub fn ValuesStore.unset(mut s: ValuesStore, key: str)
pub fn ValuesStore.pull(mut s: ValuesStore, key: str, default: std.json.Value) -> std.json.Value
pub fn ValuesStore.pull_option(mut s: ValuesStore, key: str) -> Option<std.json.Value>

pub fn ValuesStore.increment_by(mut s: ValuesStore, key: str, steps: i64) -> () fails { SessionError }
pub fn ValuesStore.increment(mut s: ValuesStore, key: str) -> () fails { SessionError }
pub fn ValuesStore.decrement_by(mut s: ValuesStore, key: str, steps: i64) -> () fails { SessionError }
pub fn ValuesStore.decrement(mut s: ValuesStore, key: str) -> () fails { SessionError }

pub fn ValuesStore.update(mut s: ValuesStore, values: Map<str, std.json.Value>)
pub fn ValuesStore.merge(mut s: ValuesStore, values: Map<str, std.json.Value>)   // deep merge
pub fn ValuesStore.clear(mut s: ValuesStore)
```

Notes:
- `has` matches `@adonisjs/session`: arrays must be non-empty, and falsy scalars (`0`, `""`, `false`, `null`) are considered absent. `has_with_array_check(key, false)` keeps empty arrays present. `contains_key` checks mere presence.
- Every mutator (including `pull` on a missing key and `clear`) marks the store modified, mirroring the TypeScript store.

### Serialization codecs

Session payload (store value) and cookie codec.

```blood
pub fn encode_record(record: SessionRecord) -> str
pub fn decode_record(text: str) -> SessionRecord fails { SessionError }

pub fn encode_cookie(data: Map<str, std.json.Value>) -> str
pub fn encode_cookie_with_expiry(data: Map<str, std.json.Value>, expires_at_ms: u64) -> str
pub fn decode_cookie(encoded: str, now_ms: u64) -> Map<str, std.json.Value> fails { SessionError }
```

- `encode_record` produces JSON `{"data":{...},"expires_at":<u64>|null}`; `decode_record` rejects non-JSON, non-object, missing `data`, and non-numeric `expires_at` with `MalformedRecord`. `data.expires_at` is a **number of epoch milliseconds** (or `null`), not an ISO string.
- `encode_cookie` base64url-encodes (no padding) `{"message":<data>}` — the same envelope shape the AdonisJS `CookieClient`/`MessageBuilder` writes. `encode_cookie_with_expiry` adds `"expiryDate": <epoch ms>`; `decode_cookie` rejects a payload at `now_ms >= expiryDate` with `CookieExpired`.

### MemoryStore

Synchronous in-process store matching `src/stores/memory.ts` (`read`, `write`, `destroy`, `touch`) plus lazy expiry based on `expires_at` and tag bookkeeping used by `SessionManager` (`tag`/`untag`/`tagged`).

```blood
pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.read(mut s: MemoryStore, id: str, now_ms: u64) -> Option<SessionRecord>
pub fn MemoryStore.write(mut s: MemoryStore, id: str, record: SessionRecord)
pub fn MemoryStore.destroy(mut s: MemoryStore, id: str)
pub fn MemoryStore.touch(mut s: MemoryStore, id: str, now_ms: u64, ttl_ms: Option<u64>) -> bool
pub fn MemoryStore.exists(mut s: MemoryStore, id: str, now_ms: u64) -> bool
pub fn MemoryStore.len(s: MemoryStore) -> u64
pub fn MemoryStore.payload(s: MemoryStore, id: str) -> Option<str>   // encoded record JSON

pub fn MemoryStore.tag(mut s: MemoryStore, id: str, user_id: str)
pub fn MemoryStore.untag(mut s: MemoryStore, id: str)
pub fn MemoryStore.tagged(mut s: MemoryStore, user_id: str, now_ms: u64) -> Vec<TaggedSession>
```

`read` and `touch` drop entries whose `expires_at <= now_ms` (lazy expiry). `touch` with `ttl_ms: .None` clears the expiry; with `.Some(ttl)` sets it to `now_ms + ttl`.

### Session

Port of `src/session.ts`. A session is detached from storage: mutations only affect the in-memory object until `commit` / `SessionManager.save`.

```blood
pub fn Session.uninitiated(id: str) -> Session
pub fn Session.create(id: str) -> Session

pub fn Session.is_fresh(s: Session) -> bool
pub fn Session.has_regenerated_session(s: Session) -> bool
pub fn Session.is_empty(s: Session) -> bool
pub fn Session.has_been_modified(s: Session) -> bool
pub fn Session.is_dirty(s: Session) -> bool          // values modified or flash read
pub fn Session.is_discarded(s: Session) -> bool
pub fn Session.is_readonly(s: Session) -> bool
pub fn Session.is_initiated(s: Session) -> bool

// All of these require an initiated (and for writes, mutable) session and fail SessionError.
pub fn Session.put(mut s: Session, key: str, value: std.json.Value) -> () fails { SessionError }
pub fn Session.get(s: Session, key: str, default: std.json.Value) -> std.json.Value fails { SessionError }
pub fn Session.get_option(s: Session, key: str) -> Option<std.json.Value> fails { SessionError }
pub fn Session.has(s: Session, key: str) -> bool fails { SessionError }
pub fn Session.has_with_array_check(s: Session, key: str, check_arrays_length: bool) -> bool fails { SessionError }
pub fn Session.all(s: Session) -> Map<str, std.json.Value> fails { SessionError }
pub fn Session.forget(mut s: Session, key: str) -> () fails { SessionError }
pub fn Session.pull(mut s: Session, key: str, default: std.json.Value) -> std.json.Value fails { SessionError }
pub fn Session.pull_option(mut s: Session, key: str) -> Option<std.json.Value> fails { SessionError }
pub fn Session.increment(mut s: Session, key: str) -> () fails { SessionError }
pub fn Session.increment_by(mut s: Session, key: str, steps: i64) -> () fails { SessionError }
pub fn Session.decrement(mut s: Session, key: str) -> () fails { SessionError }
pub fn Session.decrement_by(mut s: Session, key: str, steps: i64) -> () fails { SessionError }
pub fn Session.clear(mut s: Session) -> () fails { SessionError }

// Flash API (response-side: queues into the response flash store)
pub fn Session.flash(mut s: Session, key: str, value: std.json.Value) -> () fails { SessionError }
pub fn Session.flash_map(mut s: Session, values: Map<str, std.json.Value>) -> () fails { SessionError }
pub fn Session.flash_all(mut s: Session, input: Map<str, std.json.Value>) -> () fails { SessionError }
pub fn Session.flash_except(mut s: Session, input: Map<str, std.json.Value>, keys: Vec<str>) -> () fails { SessionError }
pub fn Session.flash_only(mut s: Session, input: Map<str, std.json.Value>, keys: Vec<str>) -> () fails { SessionError }
pub fn Session.reflash(mut s: Session) -> () fails { SessionError }
pub fn Session.reflash_only(mut s: Session, keys: Vec<str>) -> () fails { SessionError }
pub fn Session.reflash_except(mut s: Session, keys: Vec<str>) -> () fails { SessionError }

// Flash reads (current request's flash messages)
pub fn Session.flash_messages(s: Session) -> Map<str, std.json.Value>
pub fn Session.flash_get(s: Session, key: str, default: std.json.Value) -> std.json.Value
pub fn Session.has_flash(s: Session, key: str) -> bool
pub fn Session.old(s: Session, key: str, default: std.json.Value) -> std.json.Value // alias of flash_get

// Id, discard and commit
pub fn Session.regenerate(mut s: Session) -> str
pub fn Session.regenerate_with(mut s: Session, new_id: str)
pub fn Session.discard(mut s: Session)
pub fn Session.flash_key(s: Session) -> str
pub fn Session.commit(mut s: Session, now_ms: u64) -> SessionCommit
```

### SessionManager

Owns a `MemoryStore` and the config. `save` applies the commit plan produced by `Session.commit` to the store.

```blood
pub fn SessionManager.new() -> SessionManager
pub fn SessionManager.with_config(config: SessionConfig) -> SessionManager
pub fn SessionManager.with_ttl(ttl_ms: u64) -> SessionManager

pub fn SessionManager.create(mut m: SessionManager, now_ms: u64) -> Session
pub fn SessionManager.create_with_id(mut m: SessionManager, id: str, now_ms: u64) -> Session
pub fn SessionManager.load(mut m: SessionManager, id: str, now_ms: u64) -> Option<Session>
pub fn SessionManager.load_readonly(mut m: SessionManager, id: str, now_ms: u64) -> Option<Session>
pub fn SessionManager.load_or_create(mut m: SessionManager, id: str, now_ms: u64) -> Session
pub fn SessionManager.save(mut m: SessionManager, mut s: Session, now_ms: u64) -> SessionCommit
pub fn SessionManager.regenerate(mut m: SessionManager, mut s: Session) -> str
pub fn SessionManager.update_expiry(mut m: SessionManager, id: str, now_ms: u64) -> bool
pub fn SessionManager.touch(mut m: SessionManager, id: str, now_ms: u64) -> bool
pub fn SessionManager.destroy(mut m: SessionManager, id: str)
pub fn SessionManager.get_data(mut m: SessionManager, id: str, now_ms: u64) -> Option<Map<str, std.json.Value>>

pub fn SessionManager.supports_tagging(m: SessionManager) -> bool
pub fn SessionManager.tag(mut m: SessionManager, id: str, user_id: str)
pub fn SessionManager.untag(mut m: SessionManager, id: str)
pub fn SessionManager.tagged(mut m: SessionManager, user_id: str, now_ms: u64) -> Vec<TaggedSession>
pub fn SessionManager.store_view(s: SessionManager) -> MemoryStore
```

`load`/`load_readonly` return `.None` for missing or expired sessions. `load_readonly` keeps the `__flash__` bucket inside values and refuses mutations with `NotMutable`; committing it is a no-op (`.None`). `load_or_create` reuses the supplied id when no live session exists.

## Events

Published through `artery.diagnostics.Events` (channel `artery:session:<event>`). Functions that
publish declare `needs { artery.diagnostics.Events }`; provide `Events.Silent` to ignore them.

| Event | When | Fields |
| --- | --- | --- |
| `created` | `create`, `create_with_id`, or `load_or_create` falling back to a new session | `cookie` |
| `loaded` | `load`, `load_readonly` or `load_or_create` found a live session | `cookie`, `readonly` |
| `rotated` | `save` stored the session under a new id | `cookie` |
| `destroyed` | `destroy` or `save` removed a stored session | `cookie`, `reason` (`destroy`, `discarded`, `empty`) |
| `invalid` | `load`, `load_readonly` or `load_or_create` found no usable session | `cookie`, `readonly` |

`cookie` is the configured cookie **name**. Session ids and session data are never published.
Regenerating an id publishes nothing until `save`. Collection reads (`get_data`, `tagged`)
and direct `MemoryStore` use publish nothing. `destroy` takes no clock, so its event has no
timestamp.

## Flash lifecycle

The port follows the real AdonisJS `values_store.ts` / `session.ts` behaviour rather than an `age()` method (that method does not exist in this version of the source):

1. **Request N**: `flash(key, value)` writes to the response flash store (not the main values). On `commit`/`save`, the response flash store is folded into the session values under the flash key (`__flash__` by default) as `{ ...reflashed_from_previous_request, ...new_flash, ...other_flash_entries }`.
2. **Request N+1**: `load` pulls `__flash__` out of the values (marking the session dirty) and exposes its entries as `flash_messages` (`flash_get`, `has_flash`, `old`). If the request calls `reflash` / `reflash_only` / `reflash_except`, selected entries are copied into the next response flash bucket and written again on commit.
3. If nothing is reflashed, the bucket is not written; the flash is gone in the next request. If no reflash happened and no other session values changed, the session is discarded from the store (matching the TS lifecycle where a session holding only an aged-out flash does not persist).
4. `flash(key, value)` ignores falsy values (`0`, `false`, `""`, `null`) just like the TS implementation (`if (value && shouldFlashValue)`). `flash_map`, `flash_all`, `flash_except`, and `flash_only` do not apply that filter, again matching the source.

## Commit actions

`Session.commit(now_ms)` computes the action without touching storage:

| Action      | When                                                                   |
|-------------|------------------------------------------------------------------------|
| `.None`     | readonly, uninitiated, or unchanged session with no flash work        |
| `.Discarded`| `discard()` was called, or values + flash are empty after commit       |
| `.Migrated` | id changed (regenerate): old id destroyed, new id written              |
| `.Touched`  | no value changes, but the session is live: expiry refreshed (`now+ttl`)|
| `.Written`  | values or flash were modified, or the session is fresh                 |

`SessionManager.save` then applies the action. `.Discarded` also destroys any `previous_id` from a regenerated cookie, matching the TS migration cleanup.

## Design choices and deviations from the TypeScript original

- **Synchronous, explicit clock.** No promises, timers, or `Date.now()`. Every store/manager operation that checks expiry takes `now_ms: u64` (epoch milliseconds). `expires_at` is `Option<u64>`.
- **Detached session.** `Session` does not hold a store reference. `commit` returns a `SessionCommit` plan and `SessionManager.save` persists it; this keeps the session a plain value and matches the TS split between `session.commit()` and store writes.
- **Serialized store payload.** `MemoryStore` keeps entries as encoded JSON text (`{"data":{...},"expires_at":...}`) via `encode_record`/`decode_record`, plus parsed `expires_at` for lazy expiry checks. This mirrors `MemoryStore.write` serializing and `read` parsing on each read.
- **Cookie envelope.** `encode_cookie` writes base64url-no-pad JSON with the `{"message": ...}` envelope used by AdonisJS `CookieClient`/`MessageBuilder`. Expiry is stored as a numeric `expiryDate` epoch-ms field (the TS codec uses an ISO-8601 string). Cookies are **unsigned plain values**; signature/encryption (`s:` prefix, `MessageVerifier`) is omitted.
- **Deterministic ids.** There is no RNG/UUID dependency; `SessionManager.create` produces `"sess_<n>"`, and `Session.regenerate` appends a deterministic `-r<n>` suffix. `regenerate_with(id)` and `SessionManager.regenerate` allow explicit/manager ids. Tests rely on this determinism.
- **Dotted object paths only.** `ValuesStore` handles dot-separated object keys (`user.profile.name`); bracket and array-index paths (`items[0]`) are not implemented.
- **No `age()` literal.** As noted above, this AdonisJS version ages flash messages by moving `__flash__` into `flash_messages` on load and dropping it on the next commit unless reflashed; that is the implemented semantics.
- **`supports_tagging`** is always `true` (the memory store implements tags).

## Omissions (out of scope for this package)

- HTTP layer: `SessionMiddleware`, request/response integration, cookie parsing/setting, `session.responseFlashMessages`, redirect helpers, and response `session` client (`SessionClient`).
- Signed and encrypted cookies (`CookieClient` signing/encryption, `s:`/`e:` prefixes), key derivation, and secret configuration.
- CSRF protection and related middleware/helpers.
- Persistent stores: SQL/database, Redis, File, DynamoDB (`src/stores/*` beyond memory). Only `MemoryStore` and the payload/cookie codecs are included.
- IoC container provider, config validation, exception handler rendering, and AdonisJS event emitter hooks (`session:initiated`, etc.).
- Template/Edge sharing, validation error bag helpers (`flashValidationErrors`, `getValidationError`), and request-context helpers.
- Array-index dotted paths in `ValuesStore`.
- Random/UUID session-id generation (replaced by deterministic ids).

## Testing

```sh
blood test packages/artery-session
blood test --engine vm packages/artery-session
blood check
blood lint packages/artery-session
```

52 tests cover events (native engine only), values store methods (get/has/set/unset/pull/increment/decrement/update/merge/clear/from_json, nested keys, errors), the full flash lifecycle (next-request-only visibility, reflash variants, flash_all/except/only/map, falsy filter, aging/discard on commit), session state flags and readonly/uninitiated errors, regenerate/migrate/discard, TTL and explicit-`now` expiry, `update_expiry`, touch-on-unchanged, record and cookie codecs (round-trip, expiry, malformed inputs), `MemoryStore` operations, and `SessionManager` round-trip and tagging.
