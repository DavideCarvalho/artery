# artery.config

Blood port of the core of `@adonis-agora/config`: config keys and scopes, vault
references, env mapping and coercion, canonical JSON, flatten/unflatten,
fingerprints and ETags, masking, diffing, capability wildcards, and the
in-memory versioned store with rollback, resolution and audit rows.

Source: `/home/dudousxd/personal/oss/adonis/adonis-config` (`packages/core/src/{keys,json,version,mask,diff,capabilities,types}.ts`,
`packages/adonis/src/store/{store,memory_store}.ts`, `packages/adonis/src/{define_config,env_file}.ts`).

## Package

- Name: `artery.config` (`package.blood`)
- Library: `config.blood` (namespace `artery.config`)
- Tests: `config_tests.blood`

## Ported API

| TypeScript / reference | Blood |
| --- | --- |
| config key validation, scope names | `assert_config_key`, `is_reserved_key_segment`, `assert_scope_name`, `is_valid_scope_name` |
| vault references | `VaultReference`, `is_vault_reference`, `parse_vault_reference`, `vault_reference` |
| env mapping / coercion | `env_name_of`, `key_from_env_name`, `parse_config_value`, `serialize_config_value`, `env_value_of`, `coerce_env_value` |
| canonical JSON | `CanonicalJson` (`canonical_json`), `json_stringify`, `value_eq`, `config_value_from_json_text` |
| flatten / unflatten | `flatten_object`, `unflatten_object` |
| fingerprint / etag | `fingerprint_of`, `etag_of`, `etag_matches` |
| masking | `MaskOptions`, `is_hidden_entry`, `mask_entry`, `mask_entry_with`, `mask_document`, `mask_document_with` |
| diff | `ConfigDiffKind`, `ConfigDiffRow`, `diff_documents`, `diff_summary` |
| capabilities | `CONFIG_READ`, `CONFIG_SECRETS_READ`, `CONFIG_WRITE`, `CONFIG_RESOURCE`, `capability_allows` |
| `applyChanges` | `apply_changes` |
| `MemoryStore` | `MemoryStore.{new,read,latest_version,read_version,list_versions,list_scopes,write,put,delete,rollback,record_reveal,list_audit,resolve}` |
| resolved config | `ResolvedConfig.{get,nested}` |
| browser-visible values | `is_browser_key`, `browser_values` |
| env-file helpers (subset) | `is_valid_env_name`, `shell_quote`, `dotenv_value` |

### Public signatures

```blood
// Models
pub struct ConfigScope { app: str, environment: str, label: str }
pub struct ConfigSealedTo { app: str, kid: str }
pub struct ConfigEntryState { value, vault, sealed_to, secret, reloadable, browser, description, created_at, updated_at, updated_by }
pub struct ConfigEntryView { /* state fields */ masked: bool }
pub struct ConfigDocument { app, environment, label, version, entries, created_at, created_by, message, fingerprint }
pub struct ConfigDocumentView { /* document fields */ entries: Map<str, ConfigEntryView> }
pub struct ConfigEntryInput { key, value, vault, sealed_to, secret, reloadable, browser, description, clear_description }
pub struct PutFlags { secret: bool, reloadable: bool }
pub struct WriteContext { actor: str, now: str, message: Option<str> }
pub struct TouchedEntry { key: str, before, after }
pub struct WriteResult { document: ConfigDocument, changed: bool, touched: Vec<TouchedEntry> }
pub struct VersionSummary { version, created_at, created_by, message, entries, secrets, fingerprint }
pub enum ConfigAuditAction { Set, Unset, Rollback, Reveal }
pub struct ConfigAuditRecord { id, app, environment, label, actor, action, key, version, message, at, before, after }
pub enum ConfigDiffKind { Added, Changed, Removed }
pub struct ConfigDiffRow { key: str, kind: ConfigDiffKind, before, after }
pub struct ResolvedConfig { scope, version, fingerprint, etag, entries, values }
pub struct MaskOptions { serve_sealed: bool }
pub struct VaultReference { provider: str, path: str, field: str }
pub enum ConfigValue { Null, Bool(bool), Number(f64), Str(str), Array(Vec<ConfigValue>), Object(Map<str, ConfigValue>) }
pub enum ConfigError { MissingKey, KeyTooLong, InvalidKey, ReservedSegment, InvalidScopeName, InvalidVaultReference, InvalidVaultParts, InvalidValue, InvalidEntry, KeyConflict, InvalidEnvName, NotFound, VersionNotFound, BrowserConflict }

// Keys, scopes, vault
pub fn assert_config_key(key: str) -> () fails { ConfigError }
pub fn is_reserved_key_segment(segment: str) -> bool
pub fn assert_scope_name(name: str) -> () fails { ConfigError }
pub fn is_valid_scope_name(name: str) -> bool
pub fn is_vault_reference(value: str) -> bool
pub fn parse_vault_reference(reference: str) -> VaultReference fails { ConfigError }
pub fn vault_reference(provider: str, path: str, field: str) -> str fails { ConfigError }
pub fn percent_encode(s: str) -> str

// Env, JSON, coercion
pub fn env_name_of(key: str, prefix: str) -> str
pub fn key_from_env_name(name: str) -> str
pub fn value_eq(a: ConfigValue, b: ConfigValue) -> bool
pub fn canonical_json(value: ConfigValue) -> str
pub fn json_stringify(value: ConfigValue) -> str
pub fn parse_json_value(text: str) -> Option<std.json.Value>
pub fn config_value_from_json_text(text: str) -> ConfigValue fails { ConfigError }
pub fn parse_config_value(text: str, as_string: bool) -> ConfigValue
pub fn serialize_config_value(value: ConfigValue) -> str
pub fn env_value_of(value: ConfigValue) -> str
pub fn coerce_env_value(text: str, reference: ConfigValue) -> ConfigValue
pub fn flatten_object(value: ConfigValue) -> Map<str, ConfigValue> fails { ConfigError }
pub fn unflatten_object(flat: Map<str, ConfigValue>) -> ConfigValue fails { ConfigError }
pub fn document_values(entries: Map<str, ConfigEntryState>) -> Map<str, ConfigValue>

// Versioning, masking, diff, capabilities
pub fn fingerprint_of(entries: Map<str, ConfigEntryState>) -> str
pub fn etag_of(app: str, environment: str, label: str, version: u64) -> str
pub fn etag_matches(header: Option<str>, etag: str) -> bool
pub fn is_hidden_entry(entry: ConfigEntryState) -> bool
pub fn mask_entry(entry: ConfigEntryState, can_read_secrets: bool) -> ConfigEntryView
pub fn mask_entry_with(entry: ConfigEntryState, can_read_secrets: bool, options: MaskOptions) -> ConfigEntryView
pub fn mask_document(document: ConfigDocument, can_read_secrets: bool) -> ConfigDocumentView
pub fn mask_document_with(document: ConfigDocument, can_read_secrets: bool, options: MaskOptions) -> ConfigDocumentView
pub fn diff_documents(from: ConfigDocumentView, to: ConfigDocumentView) -> Vec<ConfigDiffRow>
pub fn diff_summary(rows: [ConfigDiffRow]) -> str
pub fn capability_allows(granted: [str], required: str) -> bool

// Store
pub fn apply_changes(current: Option<ConfigDocument>, changes: [ConfigEntryInput], context: WriteContext) -> WriteResult fails { ConfigError }
pub fn MemoryStore.new() -> MemoryStore
pub fn MemoryStore.read(store: MemoryStore, scope: ConfigScope) -> Option<ConfigDocument>
pub fn MemoryStore.latest_version(store: MemoryStore, scope: ConfigScope) -> u64
pub fn MemoryStore.read_version(store: MemoryStore, scope: ConfigScope, version: u64) -> Option<ConfigDocument>
pub fn MemoryStore.list_versions(store: MemoryStore, scope: ConfigScope) -> Vec<VersionSummary>
pub fn MemoryStore.list_scopes(store: MemoryStore) -> Vec<ConfigScope>
pub fn MemoryStore.write(mut store: MemoryStore, scope: ConfigScope, changes: [ConfigEntryInput], context: WriteContext) -> WriteResult fails { ConfigError }
pub fn MemoryStore.put(mut store: MemoryStore, scope: ConfigScope, key: str, value: ConfigValue, flags: PutFlags, context: WriteContext) -> WriteResult fails { ConfigError }
pub fn MemoryStore.delete(mut store: MemoryStore, scope: ConfigScope, key: str, context: WriteContext) -> WriteResult fails { ConfigError }
pub fn MemoryStore.rollback(mut store: MemoryStore, scope: ConfigScope, to_version: u64, context: WriteContext) -> WriteResult fails { ConfigError }
pub fn MemoryStore.record_reveal(mut store: MemoryStore, scope: ConfigScope, key: str, version: u64, actor: str, now: str)
pub fn MemoryStore.list_audit(store: MemoryStore, scope: ConfigScope) -> Vec<ConfigAuditRecord>
pub fn MemoryStore.restore(mut store: MemoryStore, scope: ConfigScope, move versions: Vec<ConfigDocument>, audit: Vec<ConfigAuditRecord>)
pub fn MemoryStore.resolve(store: MemoryStore, scope: ConfigScope, can_read_secrets: bool) -> Option<ResolvedConfig>
pub fn ResolvedConfig.get(config: ResolvedConfig, key: str) -> Option<ConfigValue>
pub fn ResolvedConfig.nested(config: ResolvedConfig) -> ConfigValue fails { ConfigError }

// Browser + env helpers
pub fn is_browser_key(patterns: [str], key: str) -> bool
pub fn browser_values(view: ConfigDocumentView, patterns: [str]) -> Map<str, ConfigValue>
pub fn is_valid_env_name(name: str) -> bool
pub fn shell_quote(value: str) -> str
pub fn dotenv_value(value: str) -> str fails { ConfigError }
```

## MCP tools

`tools.blood` offers this store's read side to [`artery.mcp`](../artery-mcp/README.md), ported
from `adonis-config/packages/adonis/src/dev_tools.ts`. It is the package's only use of `artery.mcp`.

```blood
config_tools() -> artery.mcp.Toolset
call_config_tool(store: MemoryStore, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
requested_scope(request: artery.mcp.ToolRequest) -> Option<ConfigScope>
```

| Tool | Arguments besides `app`, `environment`, `label` |
| --- | --- |
| `config_list_scopes` | none, and no `app` |
| `config_list_entries` | `search`, `secret`, `reloadable`, `browser`, `page`, `limit` |
| `config_get_entry` | `key` |
| `config_list_versions` | `page`, `limit` |
| `config_diff_versions` | `from`, `to` |
| `config_list_audit` | `key`, `action`, `page`, `limit` |

- All six are read-only and need the role `config:read`.
- Secret and vault values are always masked; no argument reveals one. In diffs and the audit a
  key that was *ever* secret or a vault reference stays masked in old versions too, which is
  stricter than the TypeScript. A masked value that changed does not appear as a change.
- A role covers every application. To restrict a caller to some, check `request.input`'s `app`
  before calling, and filter `config_list_scopes`.
- Nothing is revealed, so no event is published.
- Not ported: `config_get_version`, the `updatedBy` filter, sorting, and the write tools
  (`set_entry`, `unset_entry`, `rollback`). The tools read a `MemoryStore`; for the SQL store, pass them
  `SqlStore.snapshot(request)` of `artery.config.sql`, which copies in what one request reads.

## Other stores

`plan_write`, `plan_rollback`, `PlannedWrite.publish`, `reveal_record`,
`publish_reveal`, `publish_secrets_read`, `resolve_document` and `summary_of` hold
the rules without the storage. `MemoryStore` uses them, and so does
[`artery.config.sql`](/docs/modules/config-sql/), which keeps the versions in a
database.

## Events

`MemoryStore.write`, `put`, `delete`, `rollback`, `record_reveal`, `read`,
`read_version` and `resolve` need `artery.diagnostics.Events`. Events are published under `config`. Unless
noted, each carries `app`, `environment`, `label`, `version`, `actor` and `at`, plus:

| Event | When it fires | Fields |
| --- | --- | --- |
| `entry_changed` | Once per key that differs in a newly stored version | `key`, `change` (`added`, `changed` or `removed`), `secret` |
| `published` | A new version was stored, by a write or a rollback; follows its `entry_changed` events | `entries` |
| `rolled_back` | A rollback stored a new version; follows `published` | `to_version` |
| `secret_read` | A secret value left the store: once per secret returned by `read`, `read_version` or `resolve` with `can_read_secrets`, and once per `record_reveal` | `key`, `via` (`read`, `read_version`, `resolve` or `reveal`). Only `reveal` has `actor` and `at` |

`secret` is true when the entry is or was secret, vault-backed or sealed.
Values, vault references and commit messages are never published, and neither is
the fingerprint, because it hashes secret values without a salt. No-op writes
and failed writes publish nothing. `at` is the caller's timestamp string; the
envelope `ts` is unset because the store takes no millisecond clock. `read` and
`resolve` publish nothing, even for a reader allowed to see secrets.

## Design notes

- `ConfigValue` is an affine recursive enum (no implicit sharing); helpers take
  read borrows and return owned values.
- Canonical JSON sorts object keys at every depth and emits no whitespace;
  numbers follow JavaScript `JSON.stringify` formatting for integers and the
  tested float cases. `fingerprint_of` hashes canonical JSON with real
  `std.crypto.sha256` and keeps the first 16 hex chars (matches TypeScript
  vector `8da000618d10e72b`).
- ETags are strong quoted tags `"app:environment:label:version"` with
  percent-encoded scope parts; `etag_matches` handles lists, weak `W/` tags,
  `*` and missing headers.
- `ConfigEntryInput` uses `Option` fields for `secret`, `reloadable` and
  `browser`; omitted flags inherit the existing entry, matching the TS patch
  semantics. `clear_description` models `description: null`.
- A `value` that is a `vault://` string is stored as a vault reference and
  defaults to `secret = true`. `value` and `vault` together are rejected;
  both absent unsets the entry. Secret entries marked `browser` fail with
  `BrowserConflict`.
- `MemoryStore` ports `MemoryStore` + `applyChanges`: every changed write
  creates a new immutable version, no-op writes keep the existing version,
  and rollback copies the target version's entries into a new version.
  Scope keys join `app`, `environment` and `label` with newlines (scope names
  forbid newlines). Audit ids are deterministic (`audit-N`); audit rows are
  appended only for effective changes, plus explicit reveal rows.
- `MaskOptions.serve_sealed` serves sealed ciphertext to a secret reader (the
  tenant API mode); sealed entries stay hidden from non-secret readers.
- Capabilities match `:`-separated segments; `*` matches exactly one segment
  unless it is the trailing segment, which matches zero or more segments.

## Omitted

- Multi-tenant token signing / federation, bootstrap and tenant clients.
- HTTP routes, console commands, admin/dashboard, realtime transports and the
  AdonisJS service provider/commands.
- Encryption/sealing codecs, vault resolvers (AWS/GCP/etc.), and keyed
  fingerprint option (`secretDigest`).
- Lucid/SQL persistence, audit pagination/seek, and database-backed stores.
- Config file `upsert_config_block` / Sail block and `ensure_gitignore`;
  only the safe quoting/value subset of `env_file` is ported.
- FFI and cross-package dependencies other than `artery.diagnostics`: this package is self-contained in
  Blood stdlib.

## Tests

50 tests cover key/scope matrix, env mapping and coercion, vault references,
canonical JSON vectors, flatten/unflatten, fingerprints/ETags, masking,
diffing, capability wildcards, store lifecycle (write/put/delete/rollback/
resolve/audit/scopes/isolation), browser values, and env helpers.

```sh
blood test packages/artery-config
blood test --engine vm packages/artery-config
blood lint packages/artery-config
```
