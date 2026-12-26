# artery.telescope

A self-contained Blood port of the headless observations core of
`@adonis-agora/telescope` (`packages/core/src/` from
`adonis-telescope`): entry model, in-memory
store, recorder pipeline (sampling + redaction + fingerprinting), diagnostics
adapter, alert trackers and the query/summary API. Synchronous, deterministic,
`std` only, no provider/HTTP/UI dependencies. Every time-based call takes an
explicit `now_ms: u64` (and sampling random is either deterministic internal
RNG state or caller-supplied).

## Files

- `package.blood` — package manifest (`artery.telescope`, `0.23.0`).
- `json.blood` — small owned JSON DOM, strict parser, lossy parser, encoder and
  builders used for entry `content`.
- `store.blood` — `Entry`, `RecordInput`, `EntryFilter`, `MemoryStore`,
  pagination (`list_page`), `by_trace`, `top_families`, `top_tags`, `prune`.
- `redact.blood` — sensitive-key detection, compiled specs, bounded redaction of
  JSON content and tags.
- `sampling.blood` — `Sampling`, `SamplingRule`, `is_error_entry`,
  `passes_sampling`.
- `fingerprint.blood` — exception stack-frame family hash, SQL normalization,
  FNV-1a query family hash.
- `diagnostics.blood` — `DiagnosticEvent`, `build_diagnostic_input`, and the
  pull-based `DiagnosticsWatcher` adapter.
- `alerts.blood` — `NewExceptionTracker`, `scan_new_exception_families`,
  `ThresholdRule` / `ThresholdTracker`.
- `telescope.blood` — `Telescope` recorder/query facade, request/query/
  exception input builders and `Stats`.
- `telescope_tests.blood` — 41 tests.

## Public API (condensed signatures)

### Entry and store

```blood
pub struct Entry {
    pub id: str, pub entry_type: str, pub family_hash: Option<str>,
    pub content: str, pub tags: Vec<str>, pub sequence: u64,
    pub duration_ms: Option<u64>, pub origin: str,
    pub trace_id: Option<str>, pub created_at: u64,
}
pub struct RecordInput {
    pub entry_type: str, pub content: str = "null",
    pub family_hash: Option<str> = .None, pub tags: Vec<str> = [],
    pub duration_ms: Option<u64> = .None, pub trace_id: Option<str> = .None,
    pub origin: Option<str> = .None, pub created_at: Option<u64> = .None,
    pub id: Option<str> = .None,
}
pub struct EntryFilter {
    pub entry_type: Option<str> = .None, pub tag: Option<str> = .None,
    pub any_tags: Option<Vec<str>> = .None, pub family_hash: Option<str> = .None,
    pub trace_id: Option<str> = .None, pub trace_ids: Option<Vec<str>> = .None,
    pub before: Option<u64> = .None, pub after: Option<u64> = .None,
    pub search: Option<str> = .None, pub page: u64 = 1,
    pub size: Option<u64> = .None,
}
pub struct PageMeta { pub page: u64, pub size: u64, pub count: u64, pub has_more: bool }
pub struct EntryPage { pub data: Vec<Entry>, pub meta: PageMeta }
pub struct CountBucket { pub key: str, pub count: u64 }

pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.with_cap(max_entries: u64) -> MemoryStore
pub fn MemoryStore.record(mut store: MemoryStore, input: RecordInput, now_ms: u64) -> Entry
pub fn MemoryStore.get(store: MemoryStore, id: str) -> Option<Entry>
pub fn MemoryStore.find(store: MemoryStore, id: str) -> Option<Entry>
pub fn MemoryStore.contains(store: MemoryStore, id: str) -> bool
pub fn MemoryStore.list(store: MemoryStore, filter: EntryFilter) -> Vec<Entry>
pub fn MemoryStore.list_page(store: MemoryStore, filter: EntryFilter) -> EntryPage
pub fn MemoryStore.by_trace(store: MemoryStore, trace_id: str) -> Vec<Entry>
pub fn MemoryStore.top_families(store: MemoryStore, limit: u64, type_filter: Option<str>, since_ms: Option<u64>) -> Vec<CountBucket>
pub fn MemoryStore.top_tags(store: MemoryStore, limit: u64, prefix: Option<str>, since_ms: Option<u64>) -> Vec<CountBucket>
pub fn MemoryStore.since(store: MemoryStore, from: u64, most: u64) -> Recorded   // what is new, oldest first
pub fn MemoryStore.count(store: MemoryStore) -> u64
pub fn MemoryStore.prune(mut store: MemoryStore, older_than: u64, keep_last: Option<u64>) -> u64
pub fn MemoryStore.clear(mut store: MemoryStore)
```

Entry type constants: `TYPE_REQUEST`, `TYPE_DIAGNOSTIC`, `TYPE_QUERY`,
`TYPE_JOB`, `TYPE_EXCEPTION`, `TYPE_MAIL`, `TYPE_CACHE`, `TYPE_REDIS`,
`TYPE_EVENT`, `TYPE_LOG`, `TYPE_HTTP_CLIENT`, `TYPE_PROFILE`,
`TYPE_SCHEDULED_TASK`, `TYPE_CLIENT_EXCEPTION`, `TYPE_CPU_PROFILE`, `TYPE_SPAN`.
Helpers: `is_exception_type`, `is_batch_origin`, `is_valid_entry_id`,
`resolve_created_at`, `resolve_origin`, `lower_ascii`, `upper_ascii`.

### Telescope recorder and query facade

```blood
pub struct Telescope { /* MemoryStore, Sampling, RedactOptions, RNG, counters */ }
pub fn Telescope.new() -> Telescope
pub fn Telescope.with_cap(cap: u64) -> Telescope
pub fn Telescope.with_config(cap: u64, sampling: Sampling, redaction: RedactOptions) -> Telescope
pub fn Telescope.set_sampling(mut t: Telescope, sampling: Sampling)
pub fn Telescope.sampling(t: Telescope) -> Sampling
pub fn Telescope.set_redaction(mut t: Telescope, options: RedactOptions)
pub fn Telescope.redaction(t: Telescope) -> RedactOptions
pub fn Telescope.set_rng_seed(mut t: Telescope, seed: u64)

pub fn Telescope.record(mut t: Telescope, input: RecordInput, now_ms: u64) -> Entry
pub fn Telescope.record_with_random(mut t: Telescope, input: RecordInput, now_ms: u64, random: f64) -> Entry
pub fn Telescope.record_opt(mut t: Telescope, input: RecordInput, now_ms: u64) -> Option<Entry>
pub fn Telescope.record_request(mut t: Telescope, input: RequestInput, now_ms: u64) -> Entry
pub fn Telescope.record_query(mut t: Telescope, input: QueryInput, now_ms: u64) -> Entry
pub fn Telescope.record_exception(mut t: Telescope, input: ExceptionInput, now_ms: u64) -> Entry
pub fn Telescope.record_diagnostic(mut t: Telescope, msg: DiagnosticEvent, now_ms: u64) -> Entry

pub fn Telescope.list(t: Telescope, filter: EntryFilter) -> Vec<Entry>
pub fn Telescope.list_page(t: Telescope, filter: EntryFilter) -> EntryPage
pub fn Telescope.find(t: Telescope, id: str) -> Option<Entry>
pub fn Telescope.by_trace(t: Telescope, trace_id: str) -> Vec<Entry>
pub fn Telescope.count(t: Telescope) -> u64
pub fn Telescope.top_families(t: Telescope, limit: u64, type_filter: Option<str>, since_ms: Option<u64>) -> Vec<CountBucket>
pub fn Telescope.top_tags(t: Telescope, limit: u64, prefix: Option<str>, since_ms: Option<u64>) -> Vec<CountBucket>
pub fn Telescope.prune(mut t: Telescope, older_than: u64, keep_last: Option<u64>) -> u64
pub fn Telescope.clear(mut t: Telescope)
pub fn Telescope.store(t: Telescope) -> MemoryStore
pub fn Telescope.stats(t: Telescope) -> Stats

pub struct RequestInput { method, url, status = .None, duration_ms = 0, trace_id = .None,
    user_id = .None, user_email = .None, kind = "api", tags = [], context_json = .None,
    body_json = .None, origin = .None, created_at = .None }
pub struct QueryInput { sql, connection = "default", bindings_json = "[]",
    capture_bindings = false, duration_ms = 0, method = .None, model = .None,
    in_transaction = .None, error = .None, trace_id = .None, normalize = true,
    slow_ms = 500, origin = .None, created_at = .None }
pub struct ExceptionInput { name, message, stack = .None, method = .None, url = .None,
    trace_id = .None, origin = .None, created_at = .None }
pub struct Stats { total, recorded, dropped, error_count, slowest_ms,
    by_type: Vec<CountBucket>, by_origin: Vec<CountBucket> }

pub fn build_request_input(input: RequestInput) -> RecordInput
pub fn build_query_input(input: QueryInput) -> RecordInput
pub fn build_exception_input(input: ExceptionInput) -> RecordInput
pub fn redact_input(input: RecordInput, options: RedactOptions) -> RecordInput
pub fn strip_query(url: str) -> str
```

### Sampling, redaction, fingerprinting

```blood
pub enum SamplingRule { Rate(f64), Tail { rate: f64, keep_errors: bool = false, keep_slow_ms: Option<u64> = .None } }
pub struct Sampling { pub default: Option<SamplingRule>, pub rules: Map<str, SamplingRule> }
pub fn Sampling.none() -> Sampling
pub fn Sampling.uniform(rate: f64) -> Sampling
pub fn Sampling.set(mut s: Sampling, entry_type: str, rule: SamplingRule)
pub fn Sampling.rule_for(s: Sampling, entry_type: str) -> Option<SamplingRule>
pub fn is_error_entry(input: RecordInput) -> bool
pub fn passes_sampling(sampling: Sampling, input: RecordInput, random: f64) -> bool

pub struct RedactOptions { keys = [], allow = [], paths = [], mask = "[REDACTED]",
    max_depth = 8, max_string_length = 8192, max_array_length = 200,
    max_nodes = 5000, max_content_bytes = 16384 }
pub fn RedactOptions.new() -> RedactOptions
pub fn normalize_key_name(key: str) -> str
pub fn is_sensitive_key_name(key: str) -> bool
pub fn compile_redact_spec(options: RedactOptions) -> RedactSpec
pub fn key_is_masked(spec: RedactSpec, key: str) -> bool
pub fn redact_bounded(value: Json, options: RedactOptions) -> RedactResult
pub fn redact_bounded_with(value: Json, options: RedactOptions, spec: RedactSpec) -> RedactResult
pub fn redact_json(text: str) -> str
pub fn redact_json_with(text: str, options: RedactOptions) -> str
pub fn redact_tags(tags: Vec<str>, options: RedactOptions) -> Vec<str>

pub fn top_stack_frame(stack: Option<str>) -> str
pub fn exception_family_hash(name: str, message: str, stack: Option<str>) -> str
pub fn normalize_sql(sql: str) -> str
pub fn fnv1a_hex(input: str) -> str
pub fn query_family_hash(sql: str, normalize: bool) -> str
```

### Diagnostics and alerts

```blood
pub struct DiagnosticEvent { lib, event, ts, payload_json = "null", v = .None,
    trace_id = .None, duration_ms = .None, app = .None }
pub fn is_valid_app_name(value: str) -> bool
pub fn build_diagnostic_input(msg: DiagnosticEvent) -> RecordInput

pub struct DiagnosticsWatcher { /* excluded, claimed, record_claimed */ }
pub fn DiagnosticsWatcher.new() -> DiagnosticsWatcher
pub fn DiagnosticsWatcher.with_exclude(exclude: Vec<str>) -> DiagnosticsWatcher
pub fn DiagnosticsWatcher.with_record_claimed(record_claimed: bool) -> DiagnosticsWatcher
pub fn DiagnosticsWatcher.exclude(mut w: DiagnosticsWatcher, key: str)
pub fn DiagnosticsWatcher.claim(mut w: DiagnosticsWatcher, lib: str, event: str) -> bool
pub fn DiagnosticsWatcher.release(mut w: DiagnosticsWatcher, lib: str, event: str) -> bool
pub fn DiagnosticsWatcher.should_record(w: DiagnosticsWatcher, msg: DiagnosticEvent) -> bool
pub fn DiagnosticsWatcher.ingest(mut w: DiagnosticsWatcher, mut telescope: Telescope, events: Vec<DiagnosticEvent>, now_ms: u64) -> Vec<Entry>

pub struct NewExceptionTracker { /* seen, max_families */ }
pub fn NewExceptionTracker.new() -> NewExceptionTracker
pub fn NewExceptionTracker.with_cap(max_families: u64) -> NewExceptionTracker
pub fn NewExceptionTracker.observe(mut t: NewExceptionTracker, family_hash: str, now_ms: u64, window_ms: u64) -> bool
pub fn NewExceptionTracker.resolve(mut t: NewExceptionTracker, family_hash: str)
pub fn NewExceptionTracker.clear(mut t: NewExceptionTracker)
pub fn NewExceptionTracker.size(t: NewExceptionTracker) -> u64
pub struct NewFamilyAlert { pub family_hash: str, pub entry_id: str, pub created_at: u64 }
pub fn scan_new_exception_families(t: Telescope, mut tracker: NewExceptionTracker, window_ms: u64, since_ms: Option<u64>) -> Vec<NewFamilyAlert>

pub struct ThresholdRule { pub name: str, pub entry_type: Option<str> = .None, pub min_count: u64, pub window_ms: u64 }
pub struct ThresholdAlert { pub name: str, pub firing: bool, pub newly_firing: bool, pub count: u64, pub min_count: u64, pub since_ms: u64, pub now_ms: u64 }
pub struct ThresholdTracker { /* active rules */ }
pub fn ThresholdTracker.new() -> ThresholdTracker
pub fn ThresholdTracker.evaluate(mut tracker: ThresholdTracker, t: Telescope, rule: ThresholdRule, now_ms: u64) -> ThresholdAlert
pub fn ThresholdTracker.is_firing(tracker: ThresholdTracker, name: str) -> bool

pub fn parse_json(text: str) -> Json fails { std.json.Bad }
pub fn parse_json_lossy(text: str) -> Json
pub fn encode_json(v: Json) -> str
```

## Behaviour notes

- **Entry content** is stored as JSON text (`str`), matching the TS store's
  serialized payload without needing a generic content type. `json.blood`
  provides parse/encode/redaction over an owned DOM.
- **Store ordering**: the ring buffer is kept oldest-first by `created_at`
  (insertion order breaks ties); `list`/`list_page` read newest-first. `page` is
  1-based and only applies when `size > 0` in `list`; `list_page` defaults to
  `page = 1`, `size = 50` and clamps `size` to 500, returning
  `{ page, size, count, has_more }`.
- **Ids, skew, origins**: valid explicit ids are idempotent (retry returns the
  existing entry); invalid/absent ids get `tel-<created_at>-<sequence>` (with a
  `-N` suffix on collision). `created_at` further than `MAX_FUTURE_SKEW_MS`
  (300 s) ahead of `now_ms` is clamped to `now_ms`. Origins accept
  `http|queue|schedule|cli|manual`, defaulting to `manual`.
- **Capacity / retention**: default cap 1000 (`with_cap(0)` also yields 1000),
  evicting oldest on insert. Sequence counters are monotonic and not reset by
  `clear`. `prune(older_than, keep_last)` deletes entries with
  `created_at < older_than`, retaining the newest `keep_last` doomed entries.
- **Redaction** runs in `Telescope.record` before storage: JSON content is
  parsed, keys matching the 15 default sensitive names or the heuristic
  (pass/token/auth/cookie/session/api-key/... with identifier key exceptions and
  `author`/`tokens` exclusions) are replaced by `[REDACTED]`, explicit
  `keys`/`paths` apply, `allow` suppresses heuristic matches, and depth/string/
  array/node/byte bounds insert the TS truncation markers. Tags are clipped by
  the same string/array bounds. Invalid JSON content is passed through
  unchanged.
- **Sampling**: `Sampling.rule_for` uses a per-type override else `default`;
  `Rate` is uniform downsampling and `Tail` always keeps error-looking entries
  (`failed` tag, `content.failed == true`, `content.statusCode >= 500`,
  `log level warn/error/fatal`) and entries with `duration_ms >= keep_slow_ms`.
  `Telescope.record` draws from an internal deterministic 64-bit LCG (seedable
  via `set_rng_seed`); `record_with_random` injects the random value. A dropped
  entry returns a sentinel `Entry` with `id == ""` and `sequence == 0` (the TS
  pipeline uses `-1`; `u64` cannot) and increments `dropped`.
- **Fingerprinting**: exception families are `name:message:<top stack frame>`;
  query families are 32-bit FNV-1a hex of the normalized SQL template
  (lowercased, literals replaced by `?`, whitespace collapsed) or of raw SQL
  when `normalize` is false. `top_families`/`top_tags` aggregate counts
  newest-first with ties broken by first appearance (most recent data first).
- **Diagnostics**: no `node:diagnostics_channel`; a `DiagnosticEvent` is a plain
  envelope passed to `DiagnosticsWatcher.ingest` (pull adapter) or
  `Telescope.record_diagnostic`. Valid `app` values become `app:<name>` tags;
  invalid ones are ignored. The watcher honors excludes and claims (claimed
  events skipped unless `record_claimed` is on).
- **Alerts**: `NewExceptionTracker` reports a family as new when never seen or
  last seen at least `window_ms` ago, refreshes last-seen on every observation,
  and evicts the oldest inserted family at its cap. `ThresholdTracker.evaluate`
  counts entries in `(now_ms - window_ms, now_ms]` matching an optional type,
  reports `newly_firing` only on the ok→firing transition, keeps firing state
  while the window count holds, and resolves when it drops below `min_count`.
- **`by_trace`** returns entries chronologically (oldest-first, ties by
  insertion/sequence), per the port requirement. The TS `TelescopeService.byTrace`
  delegates to `list({ traceId })` and is newest-first — this is the one
  deliberate ordering divergence.

## Tools for agents

`tools.blood` offers what a `Telescope` recorded to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `telescope:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
telescope_tools() -> artery.mcp.Toolset
call_telescope_tool(telescope: Telescope, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `telescope_list_entries` | `type`, `tag`, `familyHash`, `traceId`, `search`, `before`, `after`, `page`, `limit` |
| `telescope_get_entry` | `id` |
| `telescope_get_trace` | `traceId`, `page`, `limit` |
| `telescope_get_stats` | none |

- Listings carry no content. Content and tags go through the telescope's redaction again and have
  e-mail addresses masked, so an entry written straight to the store is covered too. Content that
  is not JSON cannot be redacted and is returned as `null`.
- `search` looks only at what would be shown, so a hit cannot reveal a masked value.
- Redaction is by key name and configured path: other personal data in a value still shows.

## Intentionally omitted

- HTTP server, SSE stream, inspector endpoints and request middleware/body
  capture gates (callers build `RequestInput`/`RecordInput` directly).
- Adonis provider, DI container, global runtime slot, live config reload,
  watcher event subscriptions (`@adonisjs/lucid`, mailer, redis, cache, queue,
  schedule, emitter, logs, HTTP client, profiling), and `diagnostics_channel`.
- Persistence drivers other than the in-memory store (Lucid/Postgres, Redis,
  federation/tenancy), background pruner timer (call `Telescope.prune` with
  explicit timestamps), and `getHealth`/Pulse metrics rollups.
- Dashboard/React UI, AI tooling, OpenTelemetry span processor, CPU profiling,
  client-error endpoint, and the full alert notifier transports (Slack/Discord).
- Ambient async context (`AsyncLocalStorage`) for trace ids/users/origin: all
  correlation fields are explicit inputs here.

## Events

Published with lib `telescope` through the `Events` service of `artery.diagnostics`.
The `Telescope.record*` functions, `DiagnosticsWatcher.ingest` and
`ThresholdTracker.evaluate` declare `needs { artery.diagnostics.Events }`.

| Event | When | Fields |
| --- | --- | --- |
| `entry_recorded` | The store kept an entry | `id`, `type`, `origin` |
| `entry_dropped` | An entry was sampled out, or its id was already stored | `type`, `reason` (`sampled`, `duplicate`) |
| `alert_triggered` | A threshold rule started firing | `rule`, `count`, `min_count`, `window_ms` |
| `alert_resolved` | A firing rule fell below its threshold | `rule`, `count`, `min_count`, `window_ms` |

Entry content and tags are never published. An entry older than everything in a
full store is evicted as it is recorded and publishes nothing.

## Recording what modules publish

`Recorder.Memory` records every event published inside the block:

```blood
provide {
    artery.diagnostics.Events.Silent,
    artery.telescope.Recorder.Memory(Telescope.new(), DiagnosticsWatcher.new()),
} {
    // ... call any module ...
    let slow = artery.telescope.Recorder.list(EntryFilter { tag: .Some("tenant:acme") })
}
```

Each event becomes a `diagnostic` entry with the tags `lib:`, `event:`, and
`trace:`, `tenant:` and `user:` when the event carries them. The sampling and
redaction of the `Telescope` you pass apply. The `DiagnosticsWatcher` mutes the
events you exclude.

Events are passed on, so other readers still see them. Telescope's own events are
passed on but not recorded, because recording one would publish another. If you
write a reader that records into a `Telescope` yourself, skip lib `telescope` too.

`Recorder` has `list`, `list_page`, `by_trace`, `stats`, `record`, `prune` and `tick`.
Events published without a time of their own take the latest one seen. Call `tick(now_ms)` when a
request starts, as `artery.telescope.ui.watch` does, so that they are not dated by the request
before it.

### One recording for several threads

`Recorder.Memory` keeps its recording inside the layer. Under `artery.server.serve_many` each
thread provides its own layers, so make the recording once and give each thread a
`Recorder.Over` it:

```blood
fn attend(seat: artery.server.Seat, state: artery.telescope.RecorderState) {
    provide { artery.diagnostics.Events.Silent } {
        provide { artery.telescope.Recorder.Over(state), artery.server.Outlet.At(seat) } {
            provide { Shop } { seat.attend() }
        }
    }
}

// In main:
let state = artery.telescope.RecorderState.new(Telescope.new(), DiagnosticsWatcher.new())
defer state.release()
artery.server.serve_many(3333, artery.server.Options {}, artery.server.Crew {}, { _ => () }) { seat =>
    attend(seat, state)
}?
```

The layer borrows the state from a parameter of the function that provides it.
`RecorderState` also has `take`, `list`, `list_page`, `by_trace`, `stats`, `record` and
`prune` and `tick`, for reading outside a layer.

A thread that copies the recording elsewhere takes a `RecordingReader` with `state.reader()`, reads
what is new with `since(from, most)` (the entries, where to read from next and how many were gone
before they were read), and releases it. `artery.telescope.fleet.run` does this.

## Tests

From the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-telescope
blood test --engine vm packages/artery-telescope
blood lint packages/artery-telescope
blood check
```

Coverage: JSON round-trip/parse/lossy, record/find/list, filters (type, tags,
any_tags, family, trace/traces, time window, case-insensitive search),
pagination + `list_page` meta/clamping, ordering ties, explicit-id dedupe and
generated-id collisions, skew clamp/origin validation, chronological `by_trace`,
top families/tags, exception/query fingerprinting, diagnostic build/record,
watcher exclude/claim/ingest, redaction defaults/custom keys/allow/paths/bounds/
tags/record pipeline, error detection + uniform/tail sampling determinism,
cap eviction/sequence/clear, prune with `keep_last`, new-exception tracker
window/resolve/cap, `scan_new_exception_families` (server + client exceptions,
since, re-alert), threshold firing/resolution/out-of-window behavior, request/
query/exception recording, and summary stats.
