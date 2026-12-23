# artery.filter

Self-contained Blood 0.0.19 port of the core and client of
`@adonis-agora/filter`.

Sources read:

- `/home/dudousxd/personal/oss/adonis/adonis-filter/packages/core/src/`
  (`in_memory.ts`, `lucid_adapter.ts`, `runner.ts`, `cursor.ts`, `query_parser.ts`,
  `filter_input.ts`, `policy.ts`, `operators.ts`, `errors.ts`, …)
- `/home/dudousxd/personal/oss/adonis/adonis-filter/packages/client/src/`
  (`filter-query-builder.ts`, `to-query-string.ts`, `validate-operator-value.ts`)

Files: `package.blood`, `types.blood`, `query.blood`, `policy.blood`,
`engine.blood`, `client.blood`, plus `parser_tests.blood`, `policy_tests.blood`,
`engine_tests.blood`, `client_tests.blood`, `events_tests.blood` (63 tests total).

## Quick example

```blood
namespace my.app

let spec = artery.filter.Spec.new(artery.filter.Allow.only(["name", "age", "role"]))
spec.set_field("age", .Number)
spec.searchable = ["name"]

let q = artery.filter.query_builder()
q.where_op("name", .Contains, .Str("fleet"))?
q.gte("age", .Int(18))?
q.sort_desc("createdAt")
q.page(1, 25)?

let input = artery.filter.parse_filter_request(q.to_query_string())
let page = artery.filter.apply(rows, input, spec)?
// page.meta = { page, size, total }, page.data = filtered rows
```

## Rows and values

Blood has no plain type aliases, so rows are written out as
`Map<str, Value>` everywhere (`Row = Map<str, Value>`). A missing key reads as
`Value.Null`. Values are `Value.Str | Int | Float | Bool | Null | List`.

## Public API

### `types.blood`

```blood
pub enum Operator { Equals, NotEquals, Contains, NotContains, IContains,
  StartsWith, EndsWith, Gt, Gte, Lt, Lte, Between, NotBetween, In, NotIn,
  IsAnyOf, IsEmpty, IsNotEmpty, IsNull, IsNotNull, Exists, NotExists, Unknown(str) }
pub fn Operator.all_names() -> Vec<str>
pub fn Operator.parse(name: str) -> Operator        // canonical names + = != <> > >= < <=
pub fn Operator.name(op: Operator) -> str
pub fn Operator.is_known/is_unary/is_array/is_tuple/is_pattern/is_range/is_scalar(op) -> bool

pub enum Value { Str(str), Int(i64), Float(f64), Bool(bool), Null, List(Vec<Value>) }
pub fn Value.str/int/float/bool/list(...) -> Value
pub fn Value.is_null(v: Value) -> bool
pub fn Value.text(v: Value) -> str
pub fn Value.json_text(v: Value) -> str

pub struct Filter { pub field: str, pub operator: Operator, pub value: Option<Value>,
  pub and: Vec<Filter>, pub or: Vec<Filter> }
pub fn Filter.leaf(field, operator, value) -> Filter
pub fn Filter.unary(field, operator) -> Filter
pub fn Filter.with_value(field, operator, value: Option<Value>) -> Filter
pub fn Filter.or_group(children: Vec<Filter>) -> Filter
pub fn Filter.and_group(children: Vec<Filter>) -> Filter

pub enum Error { Invalid(str), Unsupported(str), Definition(str) }
pub fn Error.message(e: Error) -> str

pub enum FieldKind { Str, Number, Bool, Date, Json, Unknown }
pub fn FieldKind.parse(name: str) -> FieldKind
pub fn FieldKind.name(kind: FieldKind) -> str

pub enum Direction { Asc, Desc }
pub struct SortItem { pub field: str, pub direction: Direction }
pub enum Dialect { Standard, Mssql }
pub enum KeyStyle { CamelCase, SnakeCase }
pub enum InvalidMode { Drop, Reject }
pub struct NormalizeOptions { pub drop_id: bool = true, pub strip_empty: bool = true }

pub enum Allow { All, Only(Vec<str>) }
pub fn Allow.all() -> Allow
pub fn Allow.only(fields: Vec<str>) -> Allow
pub fn Allow.contains(a: Allow, field: str) -> bool

pub struct Spec {
  pub filterable: Allow
  pub sortable: Option<Allow> = .None      // None => same as filterable
  pub searchable: Vec<str> = []
  pub field_types: Map<str, FieldKind>
  pub default_size: u64 = 25
  pub max_size: u64 = 100
  pub invalid: InvalidMode = .Drop
  pub primary_key: str = "id"
  pub aliases: Map<str, str>
}
pub fn Spec.new(filterable: Allow) -> Spec
pub fn Spec.all() -> Spec
pub fn Spec.set_field(mut s: Spec, field: str, kind: FieldKind)
pub fn Spec.set_alias(mut s: Spec, alias: str, target: str)

pub struct FilterInput {
  pub filters: Vec<Filter>, pub sort: Vec<SortItem>, pub distinct: Vec<str>,
  pub search: Option<str>, pub page: Option<u64>, pub size: Option<u64>,
  pub after: Option<str>, pub before: Option<str>, pub first: Option<u64>,
  pub last: Option<u64>, pub select: Vec<str>, pub include: Vec<str>
}
pub fn FilterInput.new() -> FilterInput

pub struct PageMeta { pub page: u64, pub size: u64, pub total: u64 }
pub struct Page { pub meta: PageMeta, pub data: Vec<Map<str, Value>> }
pub struct CursorPage { pub items: Vec<Map<str, Value>>, pub next_cursor: Option<str>,
  pub prev_cursor: Option<str>, pub has_next: bool, pub has_prev: bool }

pub enum QueryValue { Text(str), List(Vec<QueryValue>), Object(Map<str, QueryValue>) }
pub enum CoerceResult { Ok(Value), Err(str) }
pub enum FlatValue { Scalar(Value), Array(Vec<Value>), Operators(Vec<(str, Option<Value>)>) }
```

### `query.blood` — raw query-string parsers (infallible)

```blood
pub fn parse_query_string(query: str) -> QueryValue
pub fn parse_filter_request(qs: str) -> FilterInput
pub fn parse_spatie_request(qs: str) -> FilterInput
pub fn parse_sort(sort: Option<QueryValue>) -> Vec<SortItem>
pub fn parse_distinct(distinct: Option<QueryValue>) -> Vec<str>
```

- Bracket keys become nested objects; numeric indexes and `[]` become lists;
  repeated keys become lists; all-digit object keys compact to an index-sorted
  list. `+` is a space; `%XX` is decoded as strict UTF-8, falling back to the
  original part for malformed escapes or invalid UTF-8.
- Hardening limits: 1000 parameters, 20 key segments, and prototype-pollution
  keys (`__proto__`, `constructor`, `prototype`) are dropped at every level.
- `parse_filter_request`: `filter[field]=v`, `filter[field][]=a`, comma values,
  `filter[field][operator]=v`, role-style `filter[where][i]…` and top-level
  structured `where[i][field|operator|value|AND|OR]`; pagination precedence
  `page`/`size` flat → `page[number|size]` → `paginate[page|size]`.
- `parse_spatie_request`: column `filter[...]` plus `include`, sparse
  `fields[resource]` → `select`, `sort`, `search`, `distinct`, cursor
  `page[after]`/`page[before]` with `page[size]` → `first`/`last` (`after` wins
  when both are present), otherwise offset `page[number]`/`page[size]`.

### `policy.blood`

```blood
pub const MAX_FILTER_DEPTH: u64 = 10
pub fn validate_filter(f: Filter) -> () fails { Error }
pub fn validate_filters(filters: Vec<Filter>) -> () fails { Error }
pub fn resolve_alias(aliases: Map<str, str>, field: str) -> str
pub fn remap_filter_aliases(f: Filter, aliases: Map<str, str>) -> Filter
pub fn parse_date_ms(s: str) -> Option<i64>
pub fn coerce_value(value: Value, kind: FieldKind) -> CoerceResult
pub fn operator_allowed_for_kind(op: Operator, kind: FieldKind) -> bool
pub fn escape_like(value: str, dialect: Dialect) -> str
pub fn like_match(pattern: str, text: str) -> bool
pub fn normalize_input(input: Map<str, Value>, style: KeyStyle, options: NormalizeOptions) -> Map<str, Value>
pub fn prune_filter(f: Filter, spec: Spec) -> Option<Filter> fails { Error }
```

- `validate_filter` enforces non-empty field names matching
  `[A-Za-z_][A-Za-z0-9_.]*`, known operators, NULL rejection for value
  operators (`Use "isNull"`), operator value shape/arity, and nesting depth ≤ 10.
- `prune_filter` drops disallowed fields / uncoercible values in `Drop` mode and
  fails with `Invalid` in `Reject` mode; coerces string values to declared
  `Number`/`Bool`/`Date`/`Str` kinds (array/tuple elements too; pattern and
  unary values are left as-is).
- `escape_like` escapes `\`, `%`, `_` with backslash (`Standard`) or
  `[`/`]` (`Mssql`). `like_match` is case-insensitive ASCII and anchored.
- `parse_date_ms` accepts the ISO-8601 subset (`YYYY-MM-DD`, optional
  `T`/space time, `Z`/offset, fractional seconds), rejecting invalid calendar
  dates; `coerce_value` returns the original `Value.Null` unchanged.

### `engine.blood` — in-memory execution

```blood
pub fn read_field(row: Map<str, Value>, field: str) -> Value
pub fn apply(rows: Vec<Map<str, Value>>, input: FilterInput, spec: Spec) -> Page fails { Error }
pub fn apply_cursor(rows: Vec<Map<str, Value>>, input: FilterInput, spec: Spec) -> CursorPage fails { Error }
pub fn encode_cursor(values: Vec<Value>) -> str
pub fn decode_cursor(cursor: str) -> Option<Vec<Value>>
pub fn build_keyset(sorts: Vec<SortItem>, primary_key: str) -> Vec<SortItem>
pub fn reverse_keyset(keyset: Vec<SortItem>) -> Vec<SortItem>
pub fn extract_cursor_values(row: Map<str, Value>, keyset: Vec<SortItem>) -> Vec<Value>
```

- `apply`: alias remap → validation → prune/coercion → filters + trimmed search
  (OR across `spec.searchable`, ANDed with filters, `%`-escaped) → stable
  multi-key merge sort (NULL-last ascending, NULL-first descending) → optional
  `distinct` projection (alias + allow-list checked, first-seen order) → offset
  pagination with `page ≥ 1` and `size` clamped to `1..max_size`.
- Operator semantics mirror the TS in-memory adapter: missing/NULL cells fail
  every leaf (even negated); list cells on `Json`/`Unknown` fields match if any
  element matches (negated: no element matches); `in []` false, `notIn []` true
  for every row including NULL, `notIn [.., null]` false; `between` with a nil
  bound false; `isEmpty` compares to `""`.
- `apply_cursor`: keyset = allow-listed sort + primary-key tiebreaker (inherits
  the last sort direction); forward uses `after` + `first`, backward uses
  `before` + `last` (`after` wins when both present); fetches `size + 1` rows to
  derive `has_next`/`has_prev`; malformed cursors are ignored (but still count as
  supplied for `has_prev`); cursors are base64url (no pad) of a JSON array of
  typed values, decoded strictly.

### `client.blood` — query builder

```blood
pub struct QueryBuilder { … }
pub fn query_builder() -> QueryBuilder
pub fn QueryBuilder.new() -> QueryBuilder
pub fn QueryBuilder.where(mut q, field: str, value: Value)              // replace; List→in, unary name→unary, else equals
pub fn QueryBuilder.where_op(mut q, field, operator: Operator, value: Value) -> () fails { Error }
pub fn QueryBuilder.where_dynamic(mut q, field, operator: str, value: Option<Value>) -> () fails { Error }
pub fn QueryBuilder.add(mut q, field, operator: Operator, value: Value) -> () fails { Error } // range ops only
pub fn QueryBuilder.remove(mut q, field: str)
pub fn QueryBuilder.clear(mut q)
pub fn QueryBuilder.or(mut q, f: (mut QueryBuilder) -> () fails E) -> () fails { Error, E }
pub fn QueryBuilder.and(mut q, f: (mut QueryBuilder) -> () fails E) -> () fails { Error, E }
// conveniences (all fail { Error }): equals, not_equals, contains, not_contains,
// i_contains, starts_with, ends_with, in_, not_in, is_any_of, between,
// not_between, gt, gte, lt, lte, is_null, is_not_null, is_empty, is_not_empty,
// exists, not_exists; accumulating: add_gte, add_lte, add_gt, add_lt
pub fn QueryBuilder.set(mut q, key: str, value: Value)
pub fn QueryBuilder.include(mut q, relation: str)
pub fn QueryBuilder.include_all(mut q, relations: Vec<str>)
pub fn QueryBuilder.search(mut q, term: str)
pub fn QueryBuilder.distinct(mut q, field: str)
pub fn QueryBuilder.distinct_all(mut q, fields: Vec<str>)
pub fn QueryBuilder.sort(mut q, field: str, direction: Direction)
pub fn QueryBuilder.sort_dynamic(mut q, field, direction: Direction)
pub fn QueryBuilder.sort_asc(mut q, field: str)
pub fn QueryBuilder.sort_desc(mut q, field: str)
pub fn QueryBuilder.page(mut q, page: u64, size: u64 = 25) -> () fails { Error }
pub fn QueryBuilder.build(q) -> FilterInput
pub fn QueryBuilder.to_flat_object(q) -> Map<str, FlatValue>
pub fn QueryBuilder.to_query_string(q) -> str
pub fn encode_uri_component(s: str) -> str
```

- Methods are mut-self statements (`q.where(...)`), not fluent chains.
- Without groups `to_query_string` emits flat `filter[...]` parameters (key
  percent-encoded as a whole: `filter%5Bname%5D=foo`, arrays
  `filter%5Bstatus%5D[]=A`, operators `filter%5Bname%5D[contains]=fleet`,
  unary `filter%5Bx%5D[isNull]=`); with groups it emits the structured
  `where[i][field|operator|value]` form (recursing `[AND]`/`[OR]`). This output
  is read back by `parse_filter_request` and round-trip tested both flat and
  grouped.
- `build()` returns the structured `FilterInput` (extra `set()` keys are omitted;
  use `to_query_string` for those). `to_flat_object` only covers top-level
  conditions.
- Client-side validation failures use `Error.Definition`; server-side paths use
  `Error.Invalid` / `Error.Unsupported`.

## Events

`parse_filter_request`, `parse_spatie_request`, `prune_filter`, `apply` and
`apply_cursor` need `artery.diagnostics.Events`. Events are published under
`filter`:

| Event | When it fires | Fields |
| --- | --- | --- |
| `query_parsed` | A request parser finished | `format` (`plain` or `spatie`), `filters`, `sorts`, `search` |
| `invalid` | In `Drop` mode, a filter or sort was dropped by the allow-list, or a filter value by coercion | `kind` (`filter` or `sort`), `field`, `reason` |
| `sorted` | `apply` or `apply_cursor` ran with at least one allow-listed sort | `sort` (`-age,name`), `rows` |

Filter values and the search term are never published. In `Reject` mode the
call fails with `Error.Invalid` and publishes no `invalid`, because nothing fell
back. Dropped `distinct` fields publish nothing.

## Behaviour notes and deliberate deviations from the TS original

- Parsers take raw query strings (`&`-separated, no leading `?` needed) and are
  infallible; `ctx.request.qs()` / Adonis HTTP integration is not included.
- Unary coercion is skipped and unary `=` emission is preserved so structured
  `where` round-trips (`filter[x][isNull]=`).
- List-valued operator serialization uses indexed keys
  (`filter[age][between][0]`, `filter[role][notIn][0]`) instead of repeated
  keys; the parser accepts indexed keys.
- All-digit keys must parse as `u64` (no JS `Number` overflow/`01` quirks);
  implementation objects are not prototype-polluted (`toPlain` omitted).
- Dotted field names are looked up verbatim (no relation traversal) but are
  allowed by validation. Case folding is ASCII-only. Date parsing uses an
  explicit ISO subset instead of JS `Date.parse` local-time quirks; `$d` date
  tags in cursors and the projectability table check are not ported.
- Strict base64url cursor decode (no padding) and strict JSON types (objects and
  invalid nested values become `None`).
- `normalize_input` groups the two boolean flags into `NormalizeOptions`.

## Omitted

- Lucid/SQL adapter, query-builder SQL compilation, and database drivers.
- AdonisJS provider, mixins/decorators, HTTP controllers, and request/response
  bindings.
- TanStack Table / React hooks and client reactivity.
- Computed fields, full-text/vector search (`fullText`, `vectorSimilarity`),
  relations, `groupByCount`, and Lucid-specific type inference.

## Tests

From the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/artery-filter
blood test --engine vm packages/artery-filter
blood check
blood lint packages/artery-filter
```

Coverage: 12 parser tests (brackets, repeated keys, percent decoding, prototype
keys, pagination precedence, structured `where`, Spatie fields, sort/distinct),
13 policy tests (validation, depth, pruning/drop/reject, coercion, LIKE escaping
and matching, dates, kind matrix, aliases, normalization), 22 engine tests (all
22 operators, NULL rules, list cells, coercion, allow-lists, aliases, groups,
search, stable sorting, distinct, offset pagination/clamping, cursor codec,
forward/backward/malformed/filtered cursor paging, keyset helpers) and 12 client
tests (URL encoding, builder serialization/validation, builder → parser → engine
round trips flat and grouped).
