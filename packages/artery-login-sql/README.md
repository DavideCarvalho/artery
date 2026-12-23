# artery.login.sql

Keeps the accounts of [`artery.login`](../artery-login) in SQLite or PostgreSQL.

```blood
let _ = sql.migrate(artery.login.sql.migrations(1, sql.Db.dialect()))?
provide { artery.login.sql.SqlLogins } { ... }
```

`migrations(first, dialect)` takes `MIGRATION_COUNT` version numbers from `first`. The tables are
`artery_users`, `artery_sessions`, `artery_login_tokens` and `artery_login_limits` (the lockout and
mail counters, so that every process counts the same). Your tables can refer to
`artery_users(id)`; an id is not given twice.

Each thread needs its own connection, or a pool. With SQLite on threads open them with
`sql.sqlite.OpenOptions { trusted: true }` after opening the file once without it, and retry
while the open fails `Busy`. Do not provide `SqlLogins` inside a transaction of yours: a link
must be spent, and a try counted, even if what follows fails.

A database that fails or stays busy makes the request answer 500. Expired rows are deleted now
and then by sign ups and "forgot"; `LoginStore.purge(now_ms)` does it on demand. Accounts that
were never confirmed stay.

The [program of artery.login](../artery-login/README.md#a-complete-program) is a complete one.

## Tests

```sh
blood test packages/artery-login-sql
PG_URL=postgres://user:password@localhost/scratch blood test packages/artery-login-sql
```

With `PG_URL` the PostgreSQL tests **drop** the login tables and `schema_migrations` of that
database. Without it they pass without doing anything.
