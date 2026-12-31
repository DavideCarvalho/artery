# Porting playbook: AdonisJS + Agora → Blood (Artery)

Artery is a native **Blood** port of the AdonisJS packages and the Agora
libraries kept under `adonis`.

Read this before writing a package. It records the Blood rules and pitfalls
that were verified while building the reference package `packages/artery-lock`.

## Reference package

`packages/artery-lock/` (`artery.lock`) is the canonical example:

- `package.blood` — only `name` (plus optional `version`, `deps`) is accepted.
  There is **no** `description` field.
- `lock.blood` — the implementation, `namespace artery.lock`.
- `lock_tests.blood` — sibling tests in the same namespace.
- `README.md` — what was ported, the Blood API, and what was left out.

Copy its shape. Run from the Artery workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test packages/<folder>            # native
blood test --engine vm packages/<folder> # VM (no clang needed)
blood check
blood lint packages/<folder>
```

## Where the source lives

`<repo>/packages/<pkg>/src/**` is the
TypeScript source. Each repo usually has `docs/` and `tests/` too. Read the TS
code and its docs/tests before designing the Blood API; port the **core
semantics** faithfully, do not invent a different behaviour.

## Golden rules for a port

1. **Idiomatic Blood, not transliterated TS.** No `async`/`await`, no promises,
   no classes. Use structs, enums, `fails { E }` + `?`/`??`, `Option`, `Vec`,
   `Map`, traits/services only where Blood needs them. Use explicit `now_ms:
   u64` parameters or `needs { std.sys.Clock }` for time (prefer explicit
   parameters: deterministic, no `provide` needed).
   The functions of a trait cannot declare `needs`, so a trait is the wrong shape for anything
   that talks to the outside: a gateway, a model, the steps of a workflow. Use a service, or
   take a closure (`{ mut ctx, input => try ship(mut ctx, input) }`), which uses the services of
   the function around it.
2. **Core first, then breadth.** A package must compile, have meaningful tests
   covering the main behaviours of the TS original, and a `README.md` mapping
   the TS API to Blood and listing what is intentionally omitted (HTTP
   controllers, Lucid/Redis drivers, React, dashboards, DI providers, …).
3. **The only cross-package dependency is `artery.diagnostics`** (see "Events"
   below). Keep each package otherwise self-contained.
4. **No FFI, no external packages, no `dbg(...)` in library code.** Only `std`.
5. **Tests**: `test "..." { assert ... }` in `*_tests.blood`, sibling of the
   implementation files. Cover happy paths, error paths, edge cases, and at
   least a few property/round-trip checks. No `let mut` (write `let`).
6. **Finish gate**: `blood test packages/<folder>` (all pass), `blood check`
   (ok), `blood lint packages/<folder>` (0 findings). Fix everything before
   reporting.
7. **Public API**: `pub fn`, `pub struct`, `pub` fields, `pub enum`. Mark local
   helpers/fields `priv` so `blood lint` is happy. Put all files at the package
   root (`foo.blood`, `foo_tests.blood`), same `namespace`.
8. **Strings are owned** (`str` is a buffer value): returning a field of a
   borrowed parameter needs `.clone()`, or return `view str` when lifetime is
   obvious. `Vec.push` takes ownership (`push(x)` / `push(x.clone())`).

A closure parameter cannot name the error it fails with (`() -> T fails sql.Error` is refused):
it forwards `fails E`, or returns a `Result<T, sql.Error>` when the function must look at it.

Traps met by `artery.state`:

- The failures a closure forwards are not a generic parameter: write `fn f<T>(body: () -> T fails E)
  -> T fails { E }`. With `<T, E>` every call is refused for its type arguments.
- A generic function that returns what its closure made needs `() -> T from {}`, or a closure
  that captures a parameter is refused (`view_escapes`).
- Under `sql.sqlite`, SQLite's `'now'` stays at one moment on Blood 0.0.19, and is the time of
  `std.sys.Clock` since 0.0.20: bind the time, which is the same on both.
- Opening SQLite, `sql.sqlite.Memory` too, needs `std.sys.Clock` since 0.0.20. Give a test a clock in
  the same `provide`, before the database.
- Since 0.0.27 TLS and cryptography are services. What opens a connection says `needs { tls.Tls }`, and
  for PostgreSQL `crypto.Crypto` too. **Provide them once, in `main` or the test, never in a helper**: the
  layer owns the connections made under it, so a pool shared by threads that each provide their own
  compiles, and then fails over TLS.
- Since 0.0.27 SQLite needs `std.sys.Random`, `sql.sqlite.Memory` too: `std.sys.Random.Fixed` in a test.
- Since 0.0.27 a `Grant` in `package.blood` or `workspace.blood` names its `source`, as a `Dep` does.
- Since 0.0.26 a package lists every package it names, also one that came with another. A package a
  member lists itself takes no grant.
- Since 0.0.26 a generic value that is changed after a closure made it may need `T: std.Storable`.
- Since 0.0.26 the HTTP reactor answers a client that closed only its sending side.
- Since 0.0.22 a `priv` field cannot be read from another package, in its tests either.
- A layer whose parameter holds a mutex or an atomic (`Broadcast.Redis(bus)`) is refused when the
  value is a local of the function that provides it: make the value, then call a function that
  takes it as a parameter and provides the layer there.
- The bundled SQLite refused a subquery inside `VALUES`, and reads a whole table for
  `IN (SELECT ..)`.

## Events

Every module publishes what it does through the `Events` service of
`artery.diagnostics`. `packages/artery-lock` is the reference.

- `package.blood` gets `deps: [Dep { name: "artery.diagnostics" }]`.
- A function that emits, and every function that calls it, declares
  `needs { artery.diagnostics.Events }` (after the return type, before `fails`).
  Do not add it to functions that never emit. Never `provide` inside a module.
- Emit at the point where the outcome is known, once per outcome:
  `artery.diagnostics.emit("lock", "conflict", .Some(now_ms)) { => [artery.diagnostics.text("name", key)] }`.
  The field closure only runs when someone listens, so build payloads inside it.
- Pass `.Some(now_ms)` when the function has a clock and `.None` when it does
  not. Do not add a clock parameter just for events.
- Fields: `text`, `uint`, `flag`, or a `Field` with any `Payload`.
- **Never put secrets in a payload**: no passwords, tokens, session ids, key
  material, plaintext, secret config values or full request/response bodies.
- Emit from the public operation, not from a trait method, so custom stores
  and drivers do not have to know about events.
- Event names come from `site/content/events-catalog.json`.
- Tests that do not look at events run under
  `provide { artery.diagnostics.Events.Silent }`. Event tests use
  `Events.Recorded()` and `EventLog.drain()`, which need the native engine.

## Blood cheat sheet (verified)

Traps: `region` is a keyword. `std.sync.Mutex` is linear, so a struct that holds one is too: keep
it as state of a layer. An `assert` inside a `provide` whose layer holds a linear resource (a
database, `sql.InTx`) is refused: return the value and assert outside.

```blood
namespace pkg.name

@derive(Copy, Eq, Show)
pub enum Err { NotOwned, Bad { code: u64 } }

pub struct Thing { pub name: str, pub count: u64 = 0 }

// params borrow unless `mut` or `move`; `fails` comes after `-> U`
pub fn Thing.bump(mut t: Thing, by: u64) -> u64 { t.count += by; t.count }
pub fn checked(x: u64) -> u64 fails { Err } { if x == 0 { fail Err.Bad { code: 1 } } else { x } }
pub fn use_it(x: u64) -> u64 fails { Err } { let a = checked(x)?; a + 1 }
```

- Locals: `let x = 0` is already mutable. **Never** write `let mut`.
- `if cond { } else { }` is an expression. `match x { .Some(v) => v, .None => 0 }`.
- Annotate when the type is open: `let ttl: Option<u64> = match ... { .Some(t) => t, .None => dflt }`.
  A `.Some(x)`/`.None` in a comparison or tail position with nothing to infer
  from errors: annotate the binding or write `Option.Some(x)` / `Option<u64>.None`.
- `if x is .Some(v) { use(v) }`; `let .Some(v) = x else { return .None }`.
- Call a failing fn with `?` inside another `fails { .. }` fn; tests don't
  declare `fails`, just add `?` (a failing `?` fails the test with that error).
- `Option`/`Result` have `.is_some()`, `.is_none()`, `.is_ok()`, `.is_err()`,
  `.unwrap_or(x)`, `.map { v => ... }`. `?? fallback` defaults a failure or None.
- Loops: `for i in 0..n { }`, `for i in 1..=n { }`, `for x in xs { }`,
  `for x in mut xs { }` (edits in place). `while cond { }`.
  Stateful loop: `loop (i: u64 = 0, acc: u64 = 0) { if i == n { break acc }; continue(i + 1, acc + i) }`.
- `Vec<T>`: `[]`, `Vec.new()`, `.len()`, `.push(x)`, `.pop()?`, `.get(i)?`,
  `.get_view(i)`, `.get_cloned(i)`, `.contains(x)`, `.clear()`, `.sort()`,
  `.sort_by { a, b => a.n.cmp(b.n) }`, `.slice(a, b)`, `.view_of()`, `.items`.
  Indexing `v[i]` traps if out of range (fine when proven in bounds).
- `Map<K, V>`: `Map.new()`, `m.insert(k, v)`, `m.get(k)?`, `m.get_view(k)`,
  `m.get_cloned(k)`, `m.lookup(k) -> Option<V>`, `m.contains(k)`,
  `m.remove(k) -> Option<V>`, `m.len()`, `m.keys_view()`. `Set<T>`: `Set.new()`,
  `.insert(x) -> bool`, `.remove(x) -> bool`, `.contains(x)`, `.len()`,
  `.items_view()`. Map/Set order: insertion (Map) / view (Set).
- Strings: `s.len()`, `.is_empty()`, `.starts_with`, `.ends_with`, `.contains`,
  `.find(sub)?`, `.find_from(sub, i)?` (fail `NotFound`), `.trim()`, `.split(sep)`,
  `.lines()`, `.replace(a, b)`, `.chars()` (`for c: u32 in s.chars()`),
  `.byte(i)`. No `+` on str — interpolate: `"hi $name (${n + 1})"`; build with
  `std.text.push_u64(mut s, n)` or `std.text.join(vec, sep)`. Slicing `s[a..b]`
  checks UTF-8 boundaries. `'"'` char literal only with a typed slot
  (`let q: u8 = '"'`).
- `Bytes` (`std.bytes.Bytes`): growable byte buffer; `.push_byte(u8)`,
  `.push_bytes([u8])`, `.push_str(str)`, `.push_u64(n)`, `.to_str()?`,
  `.view_of()`, `Bytes.new()`, `Bytes.into_vec(move b)`.
- Numbers: arithmetic is checked; `@overflow(wrap)` for hashing/rolling math.
  `x.to_u64()`, `x.to_i64()`, etc. `std.u64.MAX`, `std.i64.MIN`.
- JSON: `@derive(std.Json)` on types; `std.json.encode(x) -> str`,
  `std.json.decode<T>(text)? -> T fails { std.json.Bad }`. For dynamic JSON use
  `std.json.Cursor` (`Cursor.new(bytes)`, `.field(k)?`, `.as_str()`, `.as_u64()`,
  `.as_bool()`, `.as_f64()`, `.as_i64()`, `.as_null()`, `.opt_*`, `.next_elem()?`,
  `.next_field()?`). Prefer typed structs + `@derive(std.Json)` (see
  `skills/blood/references/language.md`).
- Hash maps for internals: `std.Map` is unseeded (fine in-process).
- `std.crypto` exists (blake2s_256, blake2b, sha? check `blood map --sig 'std.crypto.*'`),
  `std.uuid` (`blood map --sig 'std.uuid.*'`), `std.enc` (hex/base64) are in std.
- Closures are second-class: pass literals directly, cannot store in a local or
  field. Callback params: `f: T -> U` (read borrow), `(mut T) -> U`,
  `(move T) -> U`, forwarding failures: `f: T -> U fails E` and then `f(x)?`.
  Zero-arg closure: `{ => expr }`. Trailing: `xs.filter { x => x.ok }`.
  If a callback may own a linear value, plain `<T>` on `fn` requires `Discard`.
- `view`/borrows: `fn f(x: Foo) -> str { x.name.clone() }`; to mutate the
  caller's value take `mut x: Foo`; receiver dot-calls add `mut` automatically
  (`thing.bump(1)` when `bump(mut t: Thing, ...)`). Return values you built.
- Services (only if needed): `fn f() -> u64 needs { std.sys.Clock } { std.sys.Clock.now() }`
  and tests `provide { std.sys.Clock.Fixed } { ... }`. For `std.sys.Clock.Test`
  read `blood guide testing`. Most ports should take `now_ms: u64` instead.
- `blood test` type-checks only what a test reaches: an error in `main`'s path, or in a public
  function no test calls, shows up first in `blood build`. Build the program too.
- A test that fails on `?` shows the type of the failure, not its fields. To say why, `dbg` it
  before the `fail`. A `test` block whose last expression has a value is a type mismatch.
- No `/* */` comments, only `//` and `///`. One statement per line. `;` optional
  but avoid.
- Error type must be `Discard` (struct/enum of plain values is fine).
- Lint/naming: `blood lint` checks unused values, `dbg`, naming, etc. Run it.

- A package that a member lists in `deps` cannot also be granted through `grants`: Blood says
  "exceeds its package.blood edge". `tools/sync-starter.py` keeps what `workspace.blood` cannot.

## Reading list (inside the installed Blood checkout)

- `/tmp/blood/skills/blood/SKILL.md` — start here.
- `/tmp/blood/skills/blood/references/language.md`, `traps.md`, `errors.md`.
- `/tmp/blood/docs/guide/{language,testing,effects,style,packages}.md`.
- `/tmp/blood/pkg/cache`, `pkg/ratelimit`, `pkg/schedule`, `pkg/http` — idiomatic
  libraries to imitate.
- `blood map --sig 'std.*'`, `blood show --docs <sym>`, `blood guide std`.

## Package deliverable checklist

- [ ] `packages/<folder>/package.blood` (`name: "<namespace>"`, `version: "0.32.0"`)
- [ ] implementation `.blood` file(s), `namespace` matching the package name
- [ ] `<name>_tests.blood` with solid coverage (aim 10–30 tests)
- [ ] `README.md`: source repo/files, ported API (signatures), behaviour notes,
      omitted surface, test command
- [ ] `blood test packages/<folder>` green, `blood check` ok,
      `blood lint packages/<folder>` 0 findings
- [ ] Report: package name, files, test count, API summary, gaps.
