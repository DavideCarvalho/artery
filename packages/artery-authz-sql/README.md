# artery.authz.sql

Keeps the roles, permissions and assignments of [`artery.authz`](../artery-authz/README.md) in
SQLite, PostgreSQL, MySQL or MariaDB, on `artery.orm` and Blood's `sql`. The rules are the library's own: a check
reads what the database holds about one subject, puts it in an `artery.authz.MemoryStore` and
lets `AuthzService` decide and publish its events.

## Install

It is not part of the `artery` package. With the database of your choice, a `package.blood` is:

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.authz"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-authz" }
        }
        Dep {
            name: "artery.authz.sql"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-authz-sql" }
            caps: [.Clock]
        }
        Dep {
            name: "artery.diagnostics"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" }
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.authz.sql", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
    ]
}
```

Then run `blood pkg lock`.

## Usage

```blood
provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}), artery.diagnostics.Events.Silent } {
    let _ = sql.migrate(artery.authz.sql.migrations(1, .Sqlite))?

    let authz = artery.authz.sql.SqlAuthz.with_options(artery.authz.AuthzOptions { super_admin_roles: ["root"] })
    authz.sync_role_permissions("editor", ["posts.edit", "posts.view"])?
    let ana = artery.authz.SubjectRef.user("ana")
    authz.assign_role(ana, "editor", artery.authz.AssignmentScope {})?

    let _ = authz.authorize(.Some(ana), "posts.edit", artery.authz.CheckOptions {})?
}
```

With PostgreSQL, provide `sql.pg.Open` and pass `.Postgres`. For MySQL see below. To put several libraries in one
`sql.migrate`, number the next one from `first + MIGRATION_COUNT`.

Checks and writes need `artery.diagnostics.Events` provided.

## Public API

`SqlAuthz` has the operations of `AuthzService` under the same names and arguments, each failing
also with `sql.Error`:

| Group | Operations |
| --- | --- |
| Make | `new`, `with_options`, `with_provider`, `set_super_admin_roles`, `set_role_grant` |
| Check | `check`, `can`, `cannot`, `authorize`, `has_role`, `has_any_role`, `authorize_roles`, `explain_check`, `explain_grants`, `effective_roles`, `effective_permissions`, `is_super_admin` |
| Batch | `check_many` (one subject), `check_subjects` (one permission) |
| Write | `create_role`, `create_permission`, `give_permission_to_role`, `revoke_permission_from_role`, `sync_role_permissions`, `assign_role`, `remove_role`, `set_subject_roles`, `delete_role`, `remove_subject`, `give_subject_permission`, `revoke_subject_permission` and their aliases |
| Read | `list_roles`, `list_permissions`, `get_role_permissions`, `all_role_names`, `all_role_permissions`, `get_role_assignments`, `list_role_assignments`, `subjects_with_role`, `subjects_with_role_from`, `count_subjects_for_role`, `count_subjects_by_role`, `inspect` |
| Cache | `cache_enabled`, `cache_stats`, `clear_cache` |
| Tools | `call_tool` |

`migrations(first, dialect)` and `MIGRATION_COUNT` give the tables: `authz_roles`,
`authz_permissions`, `authz_role_permissions`, `authz_subject_roles`,
`authz_subject_permissions` and `authz_lock`.

Not there: `snapshot` of the whole store, `ensure_schema` (use the migrations) and
`activate_cache` (a cache needs a time to live, so it is set in the options).

## A check never guesses

- When the database fails, the check fails with `sql.Error`. It never answers "allowed", not even
  for what token claims or the decision provider would allow by themselves.
- Super admin claims and anonymous callers are answered without reading the database, as the
  library answers them without reading its store. So they are answered while it is down.
- A check reads one subject in **one statement**, so it sees one state of the database even while
  others write.

## Cache

Off by default: every check reads the database, and a revoke counts from the next check.

`AuthzOptions { cache: true, cache_ttl_ms: 5000 }` keeps each subject's rows, per tenant.
**A permission revoked in another process, or through another `SqlAuthz`, can then still be
allowed for up to `cache_ttl_ms` after the revoke committed.** A write through the same value
empties its cache at once. An expired entry is never served, also when the database fails.

- Both `cache: true` and a `cache_ttl_ms` above 0 are needed. Unlike in `AuthzService`, `0` does
  not mean "for ever".
- Time is Blood's monotonic clock, not `CheckOptions.now_ms`. It may not advance while the
  machine is suspended.
- A read replica adds its lag to the time a revoke takes.
- Do not use a cached value inside a transaction of your own: it would keep what was never
  committed.
- `explain_check`, `explain_grants`, the listings and the tools never use it.

## Queries

`BEGIN` and `COMMIT` not counted.

| Operation | Statements |
| --- | --- |
| A check, `has_role`, `authorize_roles`, `effective_*`, `explain_*`, `check_many` | 1 (0 for anonymous or super admin, except `effective_*` and `explain_*`; 0 when cached) |
| `check_subjects` | 1 per 500 subjects not cached |
| Each listing and count, `inspect` | 1 |
| `call_tool`: `authz_list_roles` | at most 5 |
| `call_tool`: the other two | 1 |
| Writes | at most 7, with up to 500 names |

## Writes

Each write is one transaction, and they take one lock row first, so **writes run one at a time**,
on every database. Two `set_subject_roles` or `sync_role_permissions` at once end as one of the
two, never a mix; a role deleted while it is being assigned leaves no assignment without a role.
This suits roles that change far less often than they are read. Checks take no lock.

Writing what is already there changes nothing. A write that stops half way leaves nothing.
If you call one inside your own `artery.orm.Atomic`, other writes wait until you commit.

On PostgreSQL the writes expect the default isolation, `READ COMMITTED`; `artery.mysql` sets
that itself.

## MySQL and MariaDB

Provide [`artery.mysql`](../artery-mysql) in place of `sql.sqlite.Open`, and make the tables
with `artery.orm.migrate` (`sql.migrate` refuses MySQL). To the `package.blood` above, add:

```blood
Dep { name: "artery.mysql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mysql" }, caps: [.Clock, .Fs, .Net, .Random] }
Dep { name: "artery.orm", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-orm" }, caps: [.Clock] }
```

and to its `grants`:

```blood
Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
```

and remove the grant `via: ["artery.authz.sql", "artery.orm"]`: Blood refuses a grant for a package the
app now lists itself. Then:

```blood
let steps = artery.authz.sql.migrations(1, sql.Db.dialect())
let _ = artery.orm.migrate(artery.orm.with_library(steps, []))?
```

Tested on MySQL 8.4 and MariaDB 11.4.

- Names are compared byte by byte: `admin`, `Admin`, `ádmin` and `admin ` are four roles, and
  the same holds for permissions, tenants and subjects.
- There, names have a length, in characters: a role, a permission and a subject id 191; a
  tenant 128; a subject kind 64. A write with a longer one fails `sql.Error.Constraint`,
  stores nothing and publishes `authz:too_long` with the field and the limit. SQLite and
  PostgreSQL have no limit, but a source has at most 64 bytes everywhere.
- A write that waits more than the driver's `lock_timeout_ms` for the lock row fails
  `sql.Error.Busy`.

## MCP tools

`call_tool` answers `artery.authz.authz_tools` from the database, with this value's super admin
roles, configured grants and provider:

```blood
let answer = authz.call_tool(request)?
```

There is no `snapshot` returning a `MemoryStore`: `authz_list_roles` needs the total of a table
it must not load. As with `call_authz_tool`, check the caller's `authz:read` role before.

## Differences from the memory store

- Listings come sorted by name; the memory store keeps the order of creation. When two wildcard
  patterns of the same kind both allow, `Decision.matched` may name the other one.
- `list_roles`, `list_permissions`, `list_role_assignments` with an empty filter and
  `subjects_with_role` return everything they match. They have no paging.
- A string the database cannot hold (PostgreSQL has no `\0` in text) is an error or matches
  nothing.

## Tests

```sh
blood test packages/artery-authz-sql
```

That runs on SQLite. The same tests and the races run on each server whose address is given:
`PG_URL`, `ARTERY_MYSQL_URL_AUTHZ`, `ARTERY_MARIADB_URL_AUTHZ`, each a database of the
test's own, whose tables it drops.
