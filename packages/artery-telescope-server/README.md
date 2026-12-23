# artery-telescope-server (Blood port)

A Blood 0.0.19 port of the in-process central Telescope server core from
`@adonisjs/telescope-server`: ingestion validation, tenant token
verification/rotation, the in-memory entry store with filters/retention, and
response/stat helpers.

## Source

- TypeScript package:
  `/home/dudousxd/personal/oss/adonis/adonis-telescope-server/packages/telescope-server`
  (`src/`, `test/`).
- Sibling Blood package reference for Entry/Store shapes:
  `packages/artery-telescope/store.blood`.
- Blood package files:
  - `package.blood` — package `artery.telescope.server` (`version: "0.1.0"`).
  - `server.blood` — implementation (`namespace artery.telescope.server`).
  - `server_tests.blood` — sibling tests (22 tests).
  - `README.md` — this file.

## What is ported

- **Wire protocol** — `DEFAULT_INGEST_PATH = "/_telescope/v1"`,
  `WIRE_VERSION = 1`, entry type constants and validation, wire entry id
  validation, batch origins, origin resolution, `createdAt` resolution,
  ISO-8601 timestamp parsing (fractions and `Z`/`±HH:MM` offsets).
- **Limits & config helpers** — `IngestLimits` defaults (path, max entries,
  max body bytes, max entry bytes, dedupe window), normalization of the ingest
  path by `resolve_ingest_limits`, and `server_prefix` URL resolution.
- **Tenant auth** — `SecretRecord`, `TokenRegistry` (add, upsert, rotate with
  previous secret retained, revoke previous, remove, lookup, partition list,
  constant-time verify), `VerifiedTenant` capability check (`telescope:ingest`
  / `telescope:*`), expiry (`tenant_is_current`), and `shared_secret_verify`
  over a `TenantAuthRequest`.
- **Ingest pipeline** — `TelescopeServer` with `new`, `with_limits`,
  `with_store`, `ingest` and `whoami`; free `ingest` function; validation of
  malformed JSON/body, version, entry count and sizes; per-entry validation and
  normalization (id, type, tags, family hash, trace id, duration, origin,
  createdAt); reserved `app:`/`env:` tag stripping and server-injected tags
  from the verified tenant; `<app>:<entry-id>` namespacing.
- **Dedupe** — per-app recent key (`partition|id`) dedupe within a batch and
  across retries/restarts constrained by the store's existing ids.
- **Store** — `MemoryStore` with capacity eviction, `record`, `get`, `find`,
  `contains`, `list` and `list_page` (filters for type, tag, any-tags, family,
  trace id, trace ids, before/after, case-insensitive content search, page/size
  clamping), `by_trace` chronological ordering, `top_families`, `top_tags`,
  `count`, `prune` and `clear`.
- **Stats & responses** — `IngestResponse` (`status`, error or counters or
  partition/environment), `is_ok`, `body_json` wire payload encoding,
  `apps_in_store` and `server_stats` (`StoreStats`).

## Public API (highlights)

### Types and constants

```blood
pub const DEFAULT_INGEST_PATH: str = "/_telescope/v1"
pub const WIRE_VERSION: u64 = 1
pub const TELESCOPE_RESOURCE: str = "urn:artery:telescope"
pub const INGEST_CAPABILITY: str = "telescope:ingest"
pub const APP_HEADER: str = "x-telescope-app"

pub struct Entry { id, entry_type, family_hash, content, tags, sequence, duration_ms, origin, trace_id, created_at }
pub struct RecordInput { entry_type, content = "null", family_hash, tags, duration_ms, trace_id, origin, created_at, id }
pub struct EntryFilter { entry_type, tag, any_tags, family_hash, trace_id, trace_ids, before, after, search, page = 1, size }

@derive(Copy)
pub struct PageMeta { page, size, count, has_more }
pub struct EntryPage { data: Vec<Entry>, meta: PageMeta }
pub struct CountBucket { key: str, count: u64 }
```

### Store

```blood
pub struct MemoryStore { ... }

pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.with_cap(max_entries: u64) -> MemoryStore
pub fn MemoryStore.record(mut store: MemoryStore, input: RecordInput, now_ms: u64) -> Entry
pub fn MemoryStore.get(store: MemoryStore, id: str) -> Option<Entry>
pub fn MemoryStore.find(store: MemoryStore, id: str) -> Option<Entry>
pub fn MemoryStore.contains(store: MemoryStore, id: str) -> bool
pub fn MemoryStore.list(store: MemoryStore, filter: EntryFilter) -> Vec<Entry>
pub fn MemoryStore.list_page(store: MemoryStore, filter: EntryFilter) -> EntryPage
pub fn MemoryStore.by_trace(store: MemoryStore, trace_id: str) -> Vec<Entry>
pub fn MemoryStore.top_families(store: MemoryStore, limit: u64, entry_type: Option<str>, since: Option<u64>) -> Vec<CountBucket>
pub fn MemoryStore.top_tags(store: MemoryStore, limit: u64, prefix: Option<str>, since: Option<u64>) -> Vec<CountBucket>
pub fn MemoryStore.prune(mut store: MemoryStore, older_than: u64, keep_last: Option<u64>) -> u64
pub fn MemoryStore.clear(mut store: MemoryStore)
```

### Tokens and auth

```blood
pub struct VerifiedTenant { partition, environment, capabilities, client_id, expires_at }
pub struct TenantAuthRequest { token, partition, tenant }
pub struct SecretRecord { partition, secret, previous_secret, capabilities, environment, expires_at }
pub struct TokenRegistry { tenants: Vec<SecretRecord> }

pub fn TokenRegistry.add(mut r: TokenRegistry, partition: str, secret: str) -> bool
pub fn TokenRegistry.add_record(mut r: TokenRegistry, record: SecretRecord) -> bool
pub fn TokenRegistry.upsert(mut r: TokenRegistry, record: SecretRecord)
pub fn TokenRegistry.rotate(mut r: TokenRegistry, partition: str, new_secret: str) -> bool
pub fn TokenRegistry.revoke_previous(mut r: TokenRegistry, partition: str) -> bool
pub fn TokenRegistry.remove(mut r: TokenRegistry, partition: str) -> bool
pub fn TokenRegistry.tenant(r: TokenRegistry, partition: str) -> Option<SecretRecord>
pub fn TokenRegistry.partitions(r: TokenRegistry) -> Vec<str>
pub fn TokenRegistry.verify(r: TokenRegistry, token: str, app: Option<str>) -> Option<VerifiedTenant>

pub fn can_ingest(capabilities: Vec<str>) -> bool
pub fn constant_time_eq(a: str, b: str) -> bool
pub fn shared_secret_verify(tenants: Vec<SecretRecord>, request: TenantAuthRequest) -> Option<VerifiedTenant>
pub fn tenant_is_current(tenant: VerifiedTenant, now_ms: u64) -> bool
```

Rotation keeps the previous secret valid until `revoke_previous`; `upsert`
replaces the record (clearing any previous secret and expiry not supplied);
`add` rejects duplicate partitions and empty secrets. Expired tenants fail
verification once `now_ms >= expires_at`.

### Limits, ingest and stats

```blood
pub struct IngestLimits { path = "/_telescope/v1", max_entries = 1000, max_body_bytes = 2097152, max_entry_bytes = 262144, dedupe_window = 100000 }
pub fn IngestLimits.new() -> IngestLimits
pub fn resolve_ingest_limits(limits: IngestLimits) -> IngestLimits
pub fn server_prefix(url: str) -> Option<str>
pub fn parse_iso8601_ms(value: str) -> Option<u64>

pub struct IngestRequest { token, app, content_length, body }
pub struct IngestResponse { status, error, accepted, duplicates, rejected, partition, environment }
pub fn IngestResponse.is_ok(r: IngestResponse) -> bool
pub fn IngestResponse.body_json(r: IngestResponse) -> str

pub struct TelescopeServer { limits, registry, store, recent }
pub fn TelescopeServer.new(registry: TokenRegistry) -> TelescopeServer
pub fn TelescopeServer.with_limits(registry: TokenRegistry, limits: IngestLimits) -> TelescopeServer
pub fn TelescopeServer.with_store(registry: TokenRegistry, limits: IngestLimits, store: MemoryStore) -> TelescopeServer
pub fn TelescopeServer.ingest(mut server: TelescopeServer, request: IngestRequest, now_ms: u64) -> IngestResponse
pub fn TelescopeServer.whoami(server: TelescopeServer, request: IngestRequest, now_ms: u64) -> IngestResponse
pub fn ingest(mut server: TelescopeServer, request: IngestRequest, now_ms: u64) -> IngestResponse

pub struct StoreStats { total: u64, apps: Vec<CountBucket>, types: Vec<CountBucket>, tags: Vec<CountBucket> }
pub fn apps_in_store(store: MemoryStore) -> Vec<CountBucket>
pub fn server_stats(store: MemoryStore) -> StoreStats
```

`ingest` resolves the app from the request's `app` field (the HTTP adapter
would pass the `x-telescope-app` header); `whoami` returns 200 with the
verified partition/environment for any valid tenant, 401 otherwise. Ingest
returns 401 for missing/invalid/unknown/expired/wrong-app tokens, 403 when
the tenant lacks the ingest capability, 413 for body/batch/count limits, 400
for malformed bodies or unsupported wire versions, and 202 with
accepted/duplicates/rejected counters for valid batches.

## Deliberate omissions

This package is the framework-free in-process core only. The following pieces
of the TypeScript server are intentionally not implemented:

- HTTP route registration/controllers and SSE/live-tail endpoints (the
  request/response structs are plain data to be adapted by an HTTP layer).
- Persistence adapters: Lucid/SQLite, Redis and Postgres stores.
- Dashboard / React UI and static asset serving.
- The AdonisJS service provider, config loader and environment wiring.
- Ingest transports/queues (HTTP receiver, queue/batch transports, shippers).
- Multi-node federation, peer registration and remote forwarding.
- Long-term retention schedulers or background timers; `prune` is exposed as a
  synchronous call.

## Events

Published with lib `telescope-server` through the `Events` service of `artery.diagnostics`.
`TelescopeServer.ingest`, `ingest`, `TelescopeServer.whoami` and
`MemoryStore.prune` declare `needs { artery.diagnostics.Events }`.

| Event | When | Fields |
| --- | --- | --- |
| `entry_ingested` | A batch was accepted (once per 202 response) | `app`, `accepted`, `duplicates`, `rejected` |
| `entry_deduplicated` | An entry was dropped inside the dedupe window | `app`, `id` |
| `auth_rejected` | `ingest` or `whoami` answered 401 | `reason` (`missing`, `invalid`, `expired`), `app` |
| `retention_pruned` | `MemoryStore.prune` removed entries | `count`, `older_than` |

Tokens and entry content are never published. A revoked, wrong or unknown-app
token is `invalid`: the registry keeps no record of revoked secrets. `app` on
`auth_rejected` is what the sender claimed, and is only present when that app is
registered. A valid token without the ingest capability (403) publishes nothing.

## Tests

From the repository root, with Blood on `PATH`:

```bash
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-telescope-server
blood test packages/artery-telescope-server --engine vm
blood lint packages/artery-telescope-server
```

The native test lane links under the system temp directory; if `/tmp` is
tight, set `TMPDIR` to a directory on a larger filesystem. The VM lane has no
native linker dependency.
