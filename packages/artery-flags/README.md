# artery.flags

Self-contained Blood 0.0.19 port of the AdonisJS/Agora `artery-flags` core engine:
deterministic bucketing, the ruleset model with JSON round-trips, the fail-closed
evaluation engine, regex safety/matching and ruleset validation. Depends only on `artery.diagnostics`,
`artery.mcp` (for its tools) and `std`, no FFI, no `let mut`, no `dbg`.

To keep rulesets in a SQL database, with versions, an audit trail and safe concurrent edits, see [`artery.flags.sql`](../artery-flags-sql/README.md).

## Files

| File | Contents |
| --- | --- |
| `package.blood` | Package manifest (`artery.flags`, 0.12.0). |
| `value.blood` | `Value` JSON value wrapper, constructors, accessors and type helpers. |
| `ruleset.blood` | `Ruleset` / flag / rule / condition / segment / layer / metric structs, operators and builders. |
| `bucket.blood` | MurmurHash3 x86 32-bit, `BUCKET_COUNT`, `bucket_of`, `pick_variant`. |
| `regex.blood` | Byte-oriented regex parser, Thompson-NFA matcher and the `unsafe_regex_reason` guard. |
| `evaluate.blood` | `EvaluationContext`, `EvaluationDetails`, `EvaluateOptions`, `evaluate` / `evaluate_with`, operators, semver and ISO date helpers. |
| `validate.blood` | `validate_ruleset` and `validate_ruleset_with_metrics`, including prerequisite-cycle detection. |
| `bucket_tests.blood`, `evaluate_tests.blood`, `regex_tests.blood`, `validate_tests.blood`, `json_tests.blood`, `events_tests.blood` | 65 tests covering all of the above. |

Run the suite from the workspace root:

```sh
blood test packages/artery-flags
blood test --engine vm packages/artery-flags
blood lint packages/artery-flags
```

## Public API

### Bucketing (`bucket.blood`)

```blood
pub const BUCKET_COUNT: u64 = 10_000
pub fn murmur3(input: str) -> u32
pub fn murmur3_seeded(input: str, seed: u32) -> u32
pub fn bucket_of(salt: str, bucket_key: str) -> u64
pub fn pick_variant(split: [WeightedVariant], bucket: u64) -> Option<str>
```

`bucket_of` hashes `"${salt}:${bucket_key}"` (UTF-8 bytes) with MurmurHash3 x86_32 seed 0
and returns `hash % BUCKET_COUNT`. `pick_variant` walks arms in order, accumulating
`weight / total * BUCKET_COUNT` bucket ranges; zero/negative weights are skipped and no
positive weight returns `Option.None`.

> `BUCKET_COUNT` is **10 000**, matching the TypeScript source and its tests (boundary and
> quartile expectations).

### Value model (`value.blood`)

`Value` is a transparent wrapper over `std.json.Value` (`@derive(Eq, std.Json)`,
`@std.Json(transparent)`), so it round-trips through plain JSON like the TS `JsonValue`.

```blood
pub struct Value { pub raw: std.json.Value }
pub fn Value.from_null() -> Value
pub fn Value.from_bool(b: bool) -> Value
pub fn Value.from_int(n: i64) -> Value
pub fn Value.from_uint(n: u64) -> Value
pub fn Value.from_float(n: f64) -> Value
pub fn Value.from_str(s: str) -> Value
pub fn Value.from_list(values: Vec<Value>) -> Value
pub fn Value.from_object(entries: Map<str, Value>) -> Value
pub fn Value.type_name(v: Value) -> str        // null|boolean|string|number|array|object
pub fn Value.is_null(v: Value) -> bool
pub fn Value.as_bool(v: Value) -> Option<bool>
pub fn Value.as_str(v: Value) -> Option<str>
pub fn Value.as_number_text(v: Value) -> Option<str>
pub fn Value.as_f64(v: Value) -> Option<f64>
pub fn Value.as_u64(v: Value) -> Option<u64>
pub fn Value.as_i64(v: Value) -> Option<i64>
pub fn Value.as_list(v: Value) -> Option<Vec<Value>>
pub fn Value.equals(a: Value, b: Value) -> bool
pub fn value_type_of(v: Value) -> str          // boolean|string|number|json
pub fn same_type(value: Value, default_value: Value) -> bool
pub fn value_to_js_string(v: Value) -> str
```

`value_type_of` maps arrays/objects/null to `"json"`, matching `FlagDeclarationData.type`.
`same_type` lets a `null` code default accept any served type (as TS does).

### Ruleset model (`ruleset.blood`)

- `Ruleset` (`schemaVersion`, `version`, `flags`, `segments`, `layers`, `holdout`, `metrics`).
- `FlagDefinition` (`variants`, `enabled`, `offVariant`, `overrides`, `rules`, `fallthrough`,
  `prerequisites`, `salt`, `experiment`, `tags`, `declaration`).
- `Serve` (`variant` or `split` + `bucketBy`), `WeightedVariant`, `TargetingRule`, `Condition`
  (segment or attribute/op/values/negate), `Prerequisite`, `ExperimentSettings`,
  `FlagDeclarationData`, `Segment`, `MetricDefinition`, `Layer`, `Holdout`.

All structs derive `std.Json` with camelCase renames where TS uses camelCase. Optional/empty
union members are marked `@std.Json(omit_empty)`, so JSON matches the TS shape:
`{"variant":"on"}`, `{"split":[...],"bucketBy":"orgId"}`, `{"segment":"beta"}` (no null
attribute/op/values), and attribute conditions omit `segment`. Extra TS fields not modeled are
ignored by the JSON decoder.

```blood
pub const RULESET_SCHEMA_VERSION: u64 = 1
pub fn operators() -> Vec<str>
pub fn is_known_operator(op: str) -> bool             // 17 operators from TS
pub fn WeightedVariant.new(variant: str, weight: f64) -> WeightedVariant
pub fn Serve.fixed(variant: str) -> Serve
pub fn Serve.split_arms(arms: Vec<WeightedVariant>) -> Serve
pub fn Serve.split_by(arms: Vec<WeightedVariant>, bucket_by: str) -> Serve
pub fn Condition.segment(segment: str, negate: bool) -> Condition
pub fn Condition.attribute(attribute: str, op: str, values: Vec<Value>, negate: bool) -> Condition
pub fn empty_ruleset() -> Ruleset
pub fn empty_ruleset_versioned(version: str) -> Ruleset
```

Decode/encode with `std.json` directly:

```blood
let text = std.json.encode(ruleset)
let decoded = std.json.decode<Ruleset>(text)?
```

### Evaluation (`evaluate.blood`)

```blood
pub enum EvaluationReason { Static, Default, TargetingMatch, Split, Disabled, Error }
pub enum EvaluationErrorCode { FlagNotFound, ParseError, TypeMismatch, TargetingKeyMissing, General }
pub fn EvaluationReason.as_str(r: EvaluationReason) -> str
pub fn EvaluationErrorCode.as_str(c: EvaluationErrorCode) -> str

pub struct EvaluationContext { pub entries: Map<str, Value> }   // flat JSON, transparent
pub fn EvaluationContext.new() -> EvaluationContext
pub fn EvaluationContext.set(mut c: EvaluationContext, attribute: str, value: Value) -> ()
pub fn EvaluationContext.set_str(mut c: EvaluationContext, attribute: str, value: str) -> ()
pub fn EvaluationContext.set_targeting_key(mut c: EvaluationContext, key: str) -> ()
pub fn EvaluationContext.get(c: EvaluationContext, attribute: str) -> Option<Value>
pub fn EvaluationContext.targeting_key(c: EvaluationContext) -> Option<str>

pub struct EvaluateOptions { pub sticky: Map<str, str> }
pub fn EvaluateOptions.new() -> EvaluateOptions

pub fn evaluate(
    ruleset: Ruleset,
    flag_key: str,
    default_value: Value,
    context: EvaluationContext,
    options: EvaluateOptions,
) -> EvaluationDetails

pub fn evaluate_with(
    ruleset: Ruleset,
    flag_key: str,
    default_value: Value,
    context: EvaluationContext,
) -> EvaluationDetails

pub struct FlagMetadata {
    pub ruleset_version: str,
    pub rule_id, r#override, prerequisite_failed, experiment, holdout,
    pub layer, layer_excluded, sticky, configured: Option<...>,
}

pub struct EvaluationDetails {
    pub flag_key: str,
    pub value: Value,
    pub variant: Option<str>,
    pub reason: EvaluationReason,
    pub error_code: Option<EvaluationErrorCode>,
    pub error_message: Option<str>,
    pub metadata: FlagMetadata,                 // JSON key "flagMetadata"
}

pub fn parse_js_date(source: str) -> Option<f64>
pub fn compare_semver(a: str, b: str) -> Option<i32>
```

`evaluate` never fails: errors return `default_value` with reason `ERROR` and an OpenFeature
error code. Evaluation order matches TS: disabled kill switch → prerequisites (cycle/depth
guard, missing/off parent serves `offVariant` with reason `DISABLED` and
`prerequisiteFailed`) → overrides → experiment holdout/layer gate → rules in order → fallthrough
(`STATIC` when no rules or overrides exist, otherwise `DEFAULT`). Splits hash the targeting key
or `bucketBy` attribute; missing keys fail with `TARGETING_KEY_MISSING`. Sticky assignments are
honoured only on split serves and only while that arm still has positive weight. Unknown
operators, unknown variants/segments/layers, unsafe regexes, invalid splits and schema versions
newer than 1 fail closed with `PARSE_ERROR`.

Operator semantics follow the TS engine: `in` compares JS-stringified scalars and matches list
attributes element-wise; string operators use JS `String(value)` coercion; numeric comparisons
parse trimmed strings (empty string is `0`); `before`/`after` compare ISO-8601 dates as UTC
epoch milliseconds (numeric attributes are treated as epoch ms); `exists` is true for a present
non-null attribute; `negate` flips the final result. Semver accepts optional leading `v`,
compares numeric major/minor/patch and prerelease identifiers per SemVer 2.0, ignores build
metadata, and returns `None` for unparseable versions (the comparison then does not match).

### Regex safety and matching (`regex.blood`)

```blood
pub const MAX_PATTERN_LENGTH: u64 = 256
pub const MAX_MATCH_INPUT_LENGTH: u64 = 4096
pub struct RegexError { pub reason: str }
pub struct Regex { ... }
pub fn compile_regex(pattern: str) -> Regex fails { RegexError }
pub fn Regex.is_match(re: Regex, input: str) -> bool
pub fn regex_test(pattern: str, input: str) -> bool fails { RegexError }
pub fn unsafe_regex_reason(source: str) -> Option<str>
```

`unsafe_regex_reason` ports the TS guard and messages: length > 256, backreferences
(`\1`–`\9`, `\k<...>`), the nested-quantifier heuristic (`(a+)+`, `(a*)+`, `((ab)*c)+`,
`(\d{2,})+`), and compile validity. Patterns are also rejected at evaluation if they exceed
4096 compiled instructions or contain repetition counts > 1024.

The matcher is an own byte-oriented Thompson NFA (linear time, no backtracking) with
`RegExp.test` unanchored search semantics. Supported subset:

- literals and `.` (any byte except `\n`)
- `*`, `+`, `?`, `{m}`, `{m,}`, `{m,n}` (greedy or lazy — laziness does not change a boolean
  match), limited to 1024 repetitions
- character classes `[...]`, `[^...]`, ranges and escaped class shorthands
- escapes `\d \D \w \W \s \S \n \r \t \f \v \0`, plus escaped metacharacters
- `\b` / `\B` word boundaries (ASCII word characters)
- groups `(...)` and non-capturing `(?:...)`, alternation `|`
- anchors `^` and `$` (start/end of the whole input; no multiline mode)

Not supported (compile fails; `matches` fails closed): backreferences, lookaround,
flags/modifiers such as `(?i)` or `(?s)`, Unicode property classes/escapes, multiline anchors.
Class and input matching is byte/ASCII-oriented (`\w` = `[A-Za-z0-9_]`). A longer-than-4096-byte
attribute never matches, matching the TS limit.

### Validation (`validate.blood`)

```blood
pub struct RulesetIssue { pub path: str, pub message: str }
pub fn validate_ruleset(ruleset: Ruleset) -> Vec<RulesetIssue>
pub fn validate_ruleset_with_metrics(ruleset: Ruleset, external_metrics: Vec<str>) -> Vec<RulesetIssue>
```

Checks everything TS validates: schema version; segment conditions; flag variants, offVariant,
overrides, duplicate/empty rule ids, attribute/segment conditions, operators, required values,
regex safety, serve variant/split weights; prerequisite existence/variants and cycles (each
cycle once, normalized from its smallest key, e.g. `a → b → c → a`); holdout percent; layer
allocation flags, experiments, integer ranges and overlaps; unknown experiment layers; metric
definitions (`kind`, `event`, `windowMs`, `cupedMs`, `direction`); experiment metric/guardrail
references (only when `validate_ruleset_with_metrics` supplies the external list, mirroring TS's
optional `options.metrics`); experiment control/confidence; and flag declarations against the
flag's variants. Messages and paths follow the TS format.

## Tools for agents

`tools.blood` offers a `Ruleset`, ported from the dev tools of `adonis-flags` to [`artery.mcp`](../artery-mcp/README.md). Every tool is
read-only and needs the role `flags:read`; list tools take `page` and `limit` (default 20, at most
100) and return `{ items, next, total }`.

```blood
flags_tools() -> artery.mcp.Toolset
call_flags_tool(ruleset: Ruleset, request: artery.mcp.ToolRequest) -> Result<str, artery.mcp.ToolFailure>
```

| Tool | Arguments |
| --- | --- |
| `flags_list_flags` | `search`, `tag`, `page`, `limit` |
| `flags_get_flag` | `key` |
| `flags_evaluate` | `key` (omitted: every flag, paged), `targetingKey`, `attributes`, `page`, `limit` |
| `flags_list_segments` | `page`, `limit` |
| `flags_list_metrics` | `page`, `limit` |

- `flags_evaluate` publishes no event and records no exposure. It uses the declared default, or
  `null` without a declaration, and knows no sticky assignments.
- E-mail addresses (override subjects, segment members, rule values, owners) are masked.
- Not ported, because a `Ruleset` holds no such data: overview, stale flags, experiments and
  their results, change requests, audit and ops. None of the write tools is ported.

## Events

`evaluate` and `evaluate_with` need `artery.diagnostics.Events`. Each call
publishes exactly one event under `flags`:

| Event | When it fires | Fields |
| --- | --- | --- |
| `evaluated` | A variant was served (including off variants) | `key`, `variant`, `reason`, `ruleset_version` |
| `error` | The evaluation fell back to the code default | `key`, `code`, `message`, `ruleset_version` |

Prerequisite flags resolved on the way publish nothing of their own. The served
value, the targeting key and the context are never published. `changed` is not
emitted: this package holds no ruleset store, so it never sees a rule change.

## Design choices and differences from TypeScript

- **`BUCKET_COUNT` is 10 000** (see above).
- **Sticky assignments** are `Map<str, str>` on `EvaluateOptions` rather than a callback
  function, because Blood closures are second-class; the map is keyed by flag key.
- **`evaluate` takes the code default value as a required argument** (like TS) and exposes
  `evaluate_with` for the common no-sticky case.
- **Default value type check** uses the TS loose rule: a `null` default accepts any served type;
  otherwise the `typeName` must match.
- **Dates**: a deterministic ISO-8601 subset is parsed (date-only as UTC midnight, datetime with
  `Z` or ±HH:MM offset, timezone-less datetime treated as UTC). Non-ISO strings return `None`
  instead of relying on the host's `Date.parse`.
- **Numbers**: JSON numbers keep their original text via `std.json.Value`; JS-like stringification
  normalizes integer-valued numbers and uses `std.json`'s shortest float formatting. Equality of
  `Value` follows `std.json.Value` equality (exact number text), while numeric comparisons parse
  to `f64`.
- **Semver** compares arbitrarily large numeric identifiers by digit length/lexicographic order,
  so no integer overflow occurs.
- **Regex** is a conservative Thompson NFA over bytes rather than a full JS RegExp engine; the
  supported subset and compile limits are listed above.

## Omissions

Intentionally not ported (out of scope for the self-contained core engine):

- `stats.ts` (normal CDF/quantile, chi-square, proportion tests, conversion stats).
- Adonis provider, Lucid/Redis storage, queues, manager/memory store and cache layers.
- HTTP routes, dashboard/console, React components, analytics/exposure tracking and OpenFeature
  provider glue.
- TypeScript's runtime-only manager APIs (`flags.track`, exposure recording, etc.).

Everything needed to evaluate a decoded ruleset deterministically, validate it before saving
and serialize it/its results with plain `std.json` is included.
