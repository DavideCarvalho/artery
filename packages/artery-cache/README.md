# artery-cache (Blood port)

A cache that every process shares and that survive a restart: [`artery.state`](../artery-state).

A Blood 0.0.22 port of the in-memory core of `@adonisjs/cache` (the `bentocache`
memory driver) from the AdonisJS cache package.

## Source

- TypeScript package: `cache`
  (`src/`, `index.ts`, `tests/`).
- In-memory semantics reference: `bentocache` (`build/index.js`,
  `build/src/drivers/memory.js`, `base_driver.js`, tag system, namespaces).
- Blood package files:
  - `package.blood` — package `artery.cache` (`version: "0.20.1"`).
  - `cache.blood` — implementation (`namespace artery.cache`).
  - `cache_tests.blood` — 39 sibling tests.
  - `README.md` — this file.

## Public API

### Constants and types

```blood
pub const DEFAULT_PREFIX: str = "bentocache"
pub const DEFAULT_MAX_ITEMS: u64 = 1000

@derive(Copy, Eq, Show)
pub enum CacheError { BadConfig }

pub struct SetEntry {
    pub key: str
    pub value: str
    pub ttl_ms: Option<u64> = .None
    pub tags: Vec<str> = []
}

pub struct ManagerConfig {
    pub stores: Vec<str>
    pub default_store: str = "memory"
    pub prefix: str = "bentocache"
    pub max_items: u64 = 1000
}

@derive(Copy, Eq, Show)
pub struct Stats {
    pub entries: u64       // live entries in the view's namespace
    pub evictions: u64     // store-wide capacity evictions
    pub max_items: u64     // configured capacity (0 = unlimited)
}

pub linear struct Cache { ... }
pub linear struct Manager { ... }
```

`Cache` and `Manager` are linear because they own shared/linear handles:
release them with `Cache.release(move c)` and `Manager.release(move m)`.
Both are ordinary structs for method calls (`c.get(...)`, `m.set(...)`).

### Cache handle

```blood
pub fn Cache.new() -> Cache
pub fn Cache.with_options(prefix: str, max_items: u64) -> Cache
pub fn Cache.release(move c: Cache)

pub fn Cache.prefix(c: view Cache) -> str
pub fn Cache.full_key(c: view Cache, key: str) -> str
pub fn Cache.namespace(c: view Cache, name: str) -> Cache

pub fn Cache.get(c: view Cache, key: str, now_ms: u64) -> Option<str>
pub fn Cache.get_bytes(c: view Cache, key: str, now_ms: u64) -> Option<Vec<u8>>

pub fn Cache.set(c: view Cache, key: str, value: str, ttl_ms: Option<u64>, tags: [str], now_ms: u64) -> bool
pub fn Cache.set_bytes(c: view Cache, key: str, value: [u8], ttl_ms: Option<u64>, tags: [str], now_ms: u64) -> bool
pub fn Cache.set_forever(c: view Cache, key: str, value: str, tags: [str], now_ms: u64) -> bool

pub fn Cache.mset(c: view Cache, entries: [SetEntry], now_ms: u64) -> u64
pub fn Cache.mget(c: view Cache, keys: [str], now_ms: u64) -> Vec<Option<str>>

pub fn Cache.has(c: view Cache, key: str, now_ms: u64) -> bool
pub fn Cache.missing(c: view Cache, key: str, now_ms: u64) -> bool
pub fn Cache.pull(c: view Cache, key: str, now_ms: u64) -> Option<str>
pub fn Cache.delete(c: view Cache, key: str, now_ms: u64) -> bool
pub fn Cache.delete_many(c: view Cache, keys: [str], now_ms: u64) -> u64
pub fn Cache.clear(c: view Cache) -> u64

pub fn Cache.get_or_set(c: view Cache, key: str, ttl_ms: Option<u64>, tags: [str], now_ms: u64, f: () -> str) -> str
pub fn Cache.touch(c: view Cache, key: str, ttl_ms: u64, now_ms: u64) -> bool
pub fn Cache.expire(c: view Cache, key: str, now_ms: u64) -> bool

pub fn Cache.delete_by_tag(c: view Cache, tag: str, now_ms: u64) -> u64
pub fn Cache.invalidate_tag(c: view Cache, tag: str, now_ms: u64) -> u64

pub fn Cache.prune(c: view Cache, now_ms: u64) -> u64
pub fn Cache.len(c: view Cache, now_ms: u64) -> u64
pub fn Cache.is_empty(c: view Cache, now_ms: u64) -> bool
pub fn Cache.stats(c: view Cache, now_ms: u64) -> Stats
```

### Manager

```blood
pub fn Manager.new() -> Manager
pub fn Manager.with_config(move config: ManagerConfig) -> Manager fails { CacheError }
pub fn Manager.release(move m: Manager)

pub fn Manager.default_store_name(m: Manager) -> str
pub fn Manager.store_names(m: Manager) -> Vec<str>
pub fn Manager.use(m: Manager, name: str) -> Option<view Cache>
pub fn Manager.namespace(m: Manager, name: str) -> Option<Cache>
pub fn Manager.clear_all(m: Manager) -> u64

// Default-store facade (each method delegates to Cache.* on the default store):
pub fn Manager.get(m: Manager, key: str, now_ms: u64) -> Option<str>
pub fn Manager.get_bytes(m: Manager, key: str, now_ms: u64) -> Option<Vec<u8>>
pub fn Manager.set(m: Manager, key: str, value: str, ttl_ms: Option<u64>, tags: [str], now_ms: u64) -> bool
pub fn Manager.set_bytes(m: Manager, key: str, value: [u8], ttl_ms: Option<u64>, tags: [str], now_ms: u64) -> bool
pub fn Manager.set_forever(m: Manager, key: str, value: str, tags: [str], now_ms: u64) -> bool
pub fn Manager.mset(m: Manager, entries: [SetEntry], now_ms: u64) -> u64
pub fn Manager.mget(m: Manager, keys: [str], now_ms: u64) -> Vec<Option<str>>
pub fn Manager.has(m: Manager, key: str, now_ms: u64) -> bool
pub fn Manager.missing(m: Manager, key: str, now_ms: u64) -> bool
pub fn Manager.pull(m: Manager, key: str, now_ms: u64) -> Option<str>
pub fn Manager.delete(m: Manager, key: str, now_ms: u64) -> bool
pub fn Manager.delete_many(m: Manager, keys: [str], now_ms: u64) -> u64
pub fn Manager.clear(m: Manager) -> u64
pub fn Manager.get_or_set(m: Manager, key: str, ttl_ms: Option<u64>, tags: [str], now_ms: u64, f: () -> str) -> str
pub fn Manager.touch(m: Manager, key: str, ttl_ms: u64, now_ms: u64) -> bool
pub fn Manager.expire(m: Manager, key: str, now_ms: u64) -> bool
pub fn Manager.delete_by_tag(m: Manager, tag: str, now_ms: u64) -> u64
pub fn Manager.invalidate_tag(m: Manager, tag: str, now_ms: u64) -> u64
pub fn Manager.prune(m: Manager, now_ms: u64) -> u64
```

## Events

Published through `artery.diagnostics.Events` (channel `artery:cache:<event>`). Functions that
publish declare `needs { artery.diagnostics.Events }`; provide `Events.Silent` to ignore them.

| Event | When | Fields |
| --- | --- | --- |
| `hit` | `get`, `get_bytes`, `mget`, `get_or_set` or `pull` found a live entry | `key` |
| `miss` | the same reads found nothing, or an expired entry | `key` |
| `set` | a value was stored | `key`, `ttl_ms` if it expires |
| `forget` | a live key was removed by `delete`, `delete_many`, `pull`, `delete_by_tag`, `clear` or a TTL of 0 | `key` |
| `evict` | an entry was dropped to fit `max_items`, or found expired | `key`, `reason` (`capacity` or `expired`) |

`key` is the physical key (`<prefix>:<key>`); values are never published, and keys should not
be built from secrets. Bulk operations publish one event per key. Events go out after the
store lock is released, so a subscriber may use the cache. `has` and `missing` are not reads:
they publish only `evict`, when they drop an expired entry. `clear` takes no clock, so it
publishes `forget` for expired entries too, without a timestamp. `get` on bytes that are not
UTF-8 is still a `hit`, although it returns `None`.

## Behaviour notes

- **Time is explicit.** Every time-dependent operation takes `now_ms: u64`;
  there is no hidden clock or `needs` service.
- **Expiry boundary.** A TTL entry expires when `now_ms >= expires_at`, where
  `expires_at = now_ms.saturating_add(ttl_ms)`. A TTL of `.Some(0)` removes any
  existing key and stores nothing. `.None` means "forever".
- **Lazy expiry + prune.** Expired entries are removed on the next access
  (`get`, `has`, `delete`, `pull`, `touch`, `expire`, ...) and their tag links are
  cleaned up. `prune(now_ms)` removes every expired entry in the whole shared
  store (all namespaces) and returns how many were removed. `len`/`stats` count
  only live entries without mutating the store.
- **Values.** Entries are stored as bytes internally. `set`/`get` work on UTF-8
  text (`get` returns `None` for stored non-UTF-8 bytes); `set_bytes`/`get_bytes`
  read and write arbitrary bytes.
- **Keys and prefixes.** A view stores keys at `"<prefix>:<key>"`, or `key` when
  the prefix is empty. The default prefix is `"bentocache"`; trailing colons are
  stripped from configured prefixes (`"app:::"` -> `"app"`). `namespace(name)`
  appends `":<name>"` and nested namespaces append further segments.
  `full_key(key)` exposes the physical key.
- **Namespaces share one store.** A namespace view is a handle onto the same
  in-memory store with a different prefix, backed by
  `std.sync.Shared<std.sync.Mutex<Store>>`. Two handles for the same namespace
  name see the same entries.
- **Clear is subtree-scoped.** `clear()` removes every stored entry whose full
  key starts with `"<prefix>:"`, so clearing a root view also removes entries in
  nested namespaces, while clearing a nested view leaves the parent and sibling
  prefixes (including prefix-collision names such as `users` vs `users2`)
  untouched. It returns the number of stored entries removed and cleans tag
  links. `Manager.clear_all()` clears every named store and returns the total.
- **Tags are isolated per exact view prefix.** `set(..., tags)` records the tag
  under the view's exact namespace prefix, matching bentocache's namespaced tag
  keys. `delete_by_tag`/`invalidate_tag` removes every entry carrying that tag
  that was written through that exact view (and unlinks the entries' other
  tags). Tags in the root view and in nested namespace views are independent.
  Overwrites drop old tag links; deletion, expiry, eviction and prune unlink
  tags. The functions return the count of live entries removed.
- **LRU capacity.** Each store has a store-wide `max_items` limit (default 1000,
  `0` = unlimited). Entries live in an insertion-ordered `std.OrderedMap` used
  as an LRU list: the front is least-recently-used, the back is
  most-recently-used. Hits (`get`, `get_bytes`, `has`, `mget`), `touch`/`expire`,
  and overwrites refresh recency by moving the key to the back. When inserting
  would exceed `max_items`, entries are evicted from the front (including any
  expired entries still sitting there), `evictions` increments, and the evicted
  entry's tag links are cleaned. Expired entries are not proactively swept on
  insert; use `prune` if you need bulk reclamation.
- **`get_or_set`.** Checks under the lock, calls the factory outside the lock
  (so the factory may call back into the cache without deadlocking; there is no
  stampede coalescing), then writes the result with `set` semantics (TTL counted
  from the supplied `now_ms`, tags attached). A `.Some(0)` TTL returns the
  computed value but stores nothing.
- **`pull`** reads and deletes under one lock; it returns `None` if missing,
  expired, or non-UTF-8 (the key is removed either way).
- **`touch`/`expire`.** `touch(key, ttl_ms, now_ms)` resets a live key's expiry
  to `now_ms + ttl_ms` (TTL `0` makes it expire immediately). `expire(key,
  now_ms)` sets expiry to `now_ms` while leaving the entry stored until lazily
  accessed or pruned. Both return `false` for missing/already-expired keys.
- **Manager.** `Manager.new()` creates one memory store named `"memory"`.
  `Manager.with_config` validates that `stores` is non-empty and contains
  `default_store` (otherwise `CacheError.BadConfig`), ignores duplicate store
  names, and builds one independent store per name with the configured prefix
  and `max_items`. `Manager.use(name)` borrows a named store (or `None`);
  store mutations through the manager facade apply to the default store.

### Deviations from bentocache return types

BentoCache's `delete`, `deleteMany`, `deleteByTag` are mostly boolean/void
(`delete` is always `true` for memory, `deleteMany`/`deleteByTag` return
booleans). This port returns useful counts/booleans instead:

| API | BentoCache | This port |
| --- | --- | --- |
| `delete` | `true` (memory driver) | `bool`: `true` only when a live entry was removed |
| `delete_many` | `true` | `u64`: count of live entries removed |
| `delete_by_tag` / `invalidate_tag` | `boolean` | `u64`: count of live entries removed |
| `clear` | `void` | `u64`: stored entries removed |
| `prune` | `void` | `u64`: entries removed |
| `mset` | `Promise<void>` | `u64`: entries applied |
| `expire` | `void`/Promise | `bool`: whether a live key was expired |
| `touch` | — (bento has `touch` on cache entries/drivers) | `bool`: whether a live key was touched |

BentoCache also accepts `Date`/duration objects and functions for TTLs; this
port uses `Option<u64>` milliseconds only. BentoCache serializes values through
its serializer (JSON by default, supporting objects/arrays); this port stores
text or raw bytes only.

## Intentionally omitted

- **Drivers / tiers:** Redis, file, database, DynamoDB, Kysely and Orchid L2
  drivers; multi-tier (L1 memory + L2 remote) stacking; L2 sharing; remote
  namespaces; driver-specific configs (`maxSize`, `maxEntrySize`,
  `serialize: false`, prune intervals, cache instances).
- **Cache orchestration:** bus, cross-instance invalidation, grace periods,
  stale-while-revalidate, soft/hard factory timeouts, factory locks and
  stampede protection, two-tier get/set handlers, async operations/promises,
  `getOrSetForever`, `disconnect`, `getRemainingTtl`, the BentoCache emitter (see "Events" for what is published), tracing
  channels, logging, circuit breakers, error classes other than `BadConfig`.
- **AdonisJS integration:** IoC container provider, config helpers
  (`defineConfig`, `config/cache.ts`), commands, REPL bindings, Edge helpers,
  middleware, serializer/JSON support, and package exports/entrypoints.
- **Other BentoCache APIs:** `set` accepting non-string values, `deleteByTag`
  tag lists (this port takes one tag per call), `clear` options, `prune`
  background timers, and `expire` grace retention.

## Tests

From the workspace root with Blood on `PATH`:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-cache        # 43 tests, native
blood check                             # ok
blood lint packages/artery-cache        # 0 findings
```

The suite covers `set`/`get`, binary bytes, TTL boundaries, TTL zero,
overwrite/TTL reset, `delete`/`delete_many`, `get_or_set`, re-entrant factory,
`pull`, `mset`/`mget`, `touch`, `expire`, `prune`, tags and tag cleanup,
namespace key/tag isolation and shared state, nested namespaces, `clear`
subtree semantics, prefix sanitization, LRU eviction/recency, unlimited stores,
`len`/`is_empty`/`stats`, and the manager (default store, named stores,
`ManagerConfig` validation, namespaces, `clear_all`, and facade methods).

The shared-store backing uses `std.sync.Shared<std.sync.Mutex<Store>>` for
safe shared handles. Because mutex/shared operations are host-effectful,
`blood test --engine vm packages/artery-cache` reports the tests as refused
("host effects require native execution"), just like the standard library's
`Shared<Mutex<...>>` tests; run the native engine for this package.
