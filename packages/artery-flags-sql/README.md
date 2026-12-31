# artery.flags.sql

Keeps the rulesets of `artery.flags` in a SQL database, with versions and an audit
trail, on Blood's own `sql` package. SQLite, PostgreSQL, MySQL and MariaDB.

One ruleset per app and environment. Every change makes a new version. Evaluation stays
in memory: the store hands you an `artery.flags.Ruleset` and is not asked again.

## Install

It is not part of the `artery` package. This `package.blood` adds it with SQLite; then
run `blood pkg lock`. Put the release you want in `tag`.

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.app", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-app" } }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-diagnostics" } }
        Dep { name: "artery.flags", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-flags" } }
        Dep { name: "artery.flags.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-flags-sql" }, caps: [.Clock] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["artery.flags.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
}
```

`artery.app` is only needed for the cached ruleset below. For PostgreSQL, use `sql.pg`
in place of `sql.sqlite`, with the grants of Blood's `sql.pg`.

## Usage

```blood
provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}), artery.diagnostics.Events.Silent } {
    let _ = sql.migrate(artery.flags.sql.migrations(1, sql.Db.dialect()))?

    let store = artery.flags.sql.SqlStore.new()
    let shop = artery.flags.sql.Scope { app: "shop", environment: "production" }
    let author = artery.flags.sql.Author { actor: "ana", reason: .Some("launch"), now_ms }

    // The first ruleset, from the JSON `artery.flags` reads.
    let published = store.import_json(shop, text, store.latest_version(shop)?, author)?

    // One flag. `seen` is the version the editor was looking at.
    let _ = store.set_enabled(shop, "checkout", false, published.number, author)?
}
```

## Evaluating

Read the ruleset once and evaluate it as often as you like with `artery.flags.evaluate`.
`artery.app.ruleset` keeps it for `AppConfig.flags_ttl_ms`:

```blood
/// The current flags, cached for `AppConfig.flags_ttl_ms`.
fn current_flags(store: artery.flags.sql.SqlStore, shop: artery.flags.sql.Scope, now_ms: u64) -> artery.flags.Ruleset
    needs { sql.Db, artery.app.App } fails { sql.Error, artery.app.RulesetError } {
    let broken: Option<sql.Error> = .None
    let loaded: Option<artery.flags.Ruleset> = try {
        .Some(artery.app.ruleset("${shop.app}/${shop.environment}", now_ms, { =>
            try {
                store.export_json(shop)?
            } catch {
                e => {
                    broken = .Some(e)
                    .None
                }
            }
        })?)
    } catch {
        artery.app.RulesetError.NotFound => .None
        _ => ?
    }
    if broken is .Some(e) {
        fail e
    }
    loaded ?? artery.flags.empty_ruleset()
}
```

### How long a change takes to reach another process

It is there for any read that starts after the commit. With `artery.app.ruleset`:

- `flags_ttl_ms` is `0` by default, which caches nothing: the next call sees the change,
  at one query per call.
- With a TTL, another process sees it at most `flags_ttl_ms` after the commit. Nothing
  tells it sooner.
- In the process that wrote, `artery.app.forget_rulesets(now_ms)` makes the next call load.

To refresh sooner without reading the whole ruleset, poll `latest_version` (one indexed
query) and call `forget_rulesets` when it moves; the delay is then your poll interval.

A cached ruleset is still decoded and validated on every call of `artery.app.ruleset`, so
call it once per request, not once per flag.

## Public API

| Function | What it does |
| --- | --- |
| `migrations(first, dialect)`, `MIGRATION_COUNT` | The tables, for `sql.migrate` (MySQL: `artery.orm.migrate`) |
| `SqlStore.new()` | The store |
| `read`, `read_version` | `Stored { number, ruleset }`; `ruleset.version` is the number |
| `latest_version` | The current number, `0` when there is none |
| `publish(scope, ruleset, seen, author)` | Replace the whole ruleset |
| `set_flag`, `set_enabled`, `delete_flag` | Change one flag of the current version |
| `rollback(scope, number, seen, author)` | A new version with the content of an old one |
| `list_versions(scope, below, limit)` | Who made each version, newest first, at most 200 |
| `list_audit(scope, AuditQuery)` | What changed, newest first, at most 200, optionally of one flag |
| `prune(scope, keep, author)` | Delete all but the newest `keep` versions, at least the current one |
| `export_json`, `import_json` | The JSON `artery.flags` reads |
| `snapshot(scope, request)` | The `Ruleset` for `artery.flags.call_flags_tool` |

A change answers `Written { number, changed }`. Refusals are `StoreError`: `Invalid` (with
the problems `artery.flags.validate_ruleset` found), `Conflict`, `FlagNotFound`,
`VersionNotFound`, `NotJson`, `Corrupt`, `Unreadable` (a value nested too deeply to be
read back) and `TooLong` (MySQL and MariaDB only). Database failures are `sql.Error`.

## Two people at once

`seen` is the version number the editor was looking at.

| Situation | What happens |
| --- | --- |
| Different flags | Both succeed, whatever `seen` they had |
| Same flag, changed after `seen` | `Conflict { flag, seen, changed_in }`, nothing written. This holds even if it was changed back, or the version since pruned |
| Same flag, asking for what it already is | `changed: false`, nothing written |
| `publish` or `rollback` after any change since `seen` | `Conflict` with `flag: .None` |
| Two first writes of a scope | Different flags both succeed; of two publishes one wins |

**Check `changed`.** Two editors who compute the same new value from the same old one get
one write between them: the second answers `changed: false`. That matters if your value
is something like a counter: treat `changed: false` as "not mine" and read again.

A change to a segment, layer or holdout does not conflict with an edit of a flag that
uses it: it is not a change of that flag. The result is still validated as a whole.

Writers of one scope take turns: each change is one transaction that first takes the
scope's row. Nothing outside the database is called while it is held; on PostgreSQL readers do not
wait. A process that dies before the commit leaves nothing. If it dies after the commit
and before the answer, running the call again answers `changed: false`.

## Statements per operation

| Operation | Statements |
| --- | --- |
| `read`, `read_version`, `latest_version`, `export_json`, `snapshot`, `list_versions`, `list_audit` | 1 |
| `publish` | 5 |
| `set_flag`, `set_enabled`, `delete_flag` | 5, or 6 when `seen` is not current |
| `rollback` | 6 |
| `prune` | 5; 2 or 3 when there is nothing to delete |

Audit rows go in one insert, split only past 10000 bind values (about 900 flags changed
at once).

## Tables

- `flags_heads`: the current version of each app and environment.
- `flags_rulesets`: each version, the whole ruleset as JSON.
- `flags_audit`: who, when, why, which flag, and its definition before and after. For
  segments, layers, holdout and metrics there is one entry with no flag holding all of
  them before and after.

`prune` never deletes audit entries, and the conflict check reads them: do not delete
them by hand. The audit trail and the versions keep targeting keys (`overrides`, segment
members) as written; if those are personal data, they stay until you remove them. The
MCP tools mask e-mail addresses; `list_audit` does not.

## Behaviour and limits

- The store publishes no events: `artery.flags` has none for changes. The
  `artery.diagnostics.Events` requirement comes from `artery.orm.Atomic`.
- Validation is `validate_ruleset`, which does not check experiment metrics against an
  app's external list.
- JSON fields `artery.flags` does not know are dropped on import.
- `snapshot` takes the scope as well as the request, because the flags tools do not name
  one. It loads the whole current ruleset, so list totals are exact.

## MySQL and MariaDB

Provide [`artery.mysql`](../artery-mysql) in place of `sql.sqlite.Open`, and make the tables
with `artery.orm.migrate` (`sql.migrate` refuses MySQL). To the `package.blood` above, add:

```blood
Dep { name: "artery.mysql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-mysql" }, caps: [.Clock, .Fs, .Net, .Random] }
Dep { name: "artery.orm", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-orm" }, caps: [.Clock] }
```

and to its `grants`:

```blood
Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
```

and remove the grant `via: ["artery.flags.sql", "artery.orm"]`: Blood refuses a grant for a package the
app now lists itself. Then:

```blood
let steps = artery.flags.sql.migrations(1, sql.Db.dialect())
let _ = artery.orm.migrate(artery.orm.with_library(steps, []))?
```

Tested on MySQL 8.4 and MariaDB 11.4.

- There, an app, an environment and a flag key have at most 191 characters. A longer one is
  refused with `StoreError.TooLong { what, limit }` and nothing is written.
- Names are compared byte by byte: `checkout`, `Checkout` and `checkout ` are three flags.
- Rulesets, actors and reasons are `LONGTEXT`; the server's `max_allowed_packet` bounds one.
- A change that loses a deadlock is run again. Inside a transaction of your own it fails
  `sql.Error.Busy`, and the transaction is over.

## Tests

```sh
blood test packages/artery-flags-sql
```

That runs on SQLite. The same tests and the races run on each server whose address is given:
`PG_URL`, `ARTERY_MYSQL_URL_FLAGS`, `ARTERY_MARIADB_URL_FLAGS`, each a database of the
test's own, whose tables it drops.
