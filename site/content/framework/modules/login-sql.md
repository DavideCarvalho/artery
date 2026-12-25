Keeps the accounts of [`artery.login`](../artery-login) in SQLite, PostgreSQL, MySQL or
MariaDB (with [`artery.mysql`](../artery-mysql); create the tables with `artery.orm.migrate`).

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

## Second factor and linked accounts

`artery.login.Login.Full` also needs `SqlSecurity`, and its two tables. They are a second
migration, with **the next number your app has not used**:

```blood
let all = artery.login.sql.migrations(1, dialect)          // what you have already
for step in artery.login.sql.security_migrations(3, dialect) { all.push(step.clone()) }
let _ = sql.migrate(all)?
provide { artery.login.sql.SqlLogins, artery.login.sql.SqlSecurity } { ... }
```

With `artery.orm`, add them to the list of `with_library`. An app that has `artery_login` at 1
keeps its accounts and sessions. Blood refuses a number below one already applied, so take a new
one, never one in the middle.

The tables are `artery_login_totp` (the secret encrypted, recovery codes hashed) and
`artery_login_identities`. Deleting an account removes its `artery_users` row first, then the
rest; a stop in between leaves rows that sign nobody in. If tables of yours refer to
`artery_users(id)`, use `ON DELETE CASCADE` or delete your rows first, or the deletion fails.

The [program of artery.login](../artery-login/README.md#a-complete-program) is a complete one.

## Passkeys

[`artery.login.passkeys`](../artery-login-passkeys/README.md) keeps them with `SqlPasskeys`, in
the table `artery_passkeys`, a migration of its own with the next number your app has not used:

```blood
for step in artery.login.sql.passkey_migrations(7, dialect) { all.push(step.clone()) }
```

Deleting a row of `artery_users` deletes the account's passkeys: a foreign key, and on SQLite a
trigger.

## API tokens

`artery.login.Tokens` also needs `SqlTokens` and its table, a migration of its own, again with
**the next number your app has not used**:

```blood
for step in artery.login.sql.token_migrations(6, dialect) { all.push(step.clone()) }
```

It is `artery_api_tokens`, with a unique index on the account and a number from 1 to the limit:
that is what keeps requests made at once from passing the limit. Deleting an account does not
touch the table; its rows let nobody in and `sweep` removes them.

## Remembered devices

`artery.login.Devices.Remember` also needs `SqlDevices` and its table, a migration of its own,
again with **the next number your app has not used**:

```blood
for step in artery.login.sql.device_migrations(8, dialect) { all.push(step.clone()) }
```

It is `artery_login_devices`: the SHA-256 of each device's token, and the browser's name.
`SqlSecurity.delete_account` does not touch it (an app need not have the table); the layer that
forgets does, and a row left behind lets nobody in and is removed after it expires.

## Tests

```sh
blood test packages/artery-login-sql
PG_URL=postgres://user:password@localhost/scratch blood test packages/artery-login-sql
PG_URL_SECURITY=postgres://user:password@localhost/scratch2 blood test packages/artery-login-sql
```

`PG_URL_SECURITY` must be another database. With these, the PostgreSQL tests **drop** the login tables and `schema_migrations` of that
database. Without it they pass without doing anything.

MySQL and MariaDB: `ARTERY_MYSQL_URL_LOGIN`, `ARTERY_MARIADB_URL_LOGIN`,
`ARTERY_MYSQL_URL_SECURITY`, `ARTERY_MARIADB_URL_SECURITY`, and for tokens `PG_URL_TOKENS`,
`ARTERY_MYSQL_URL_TOKENS`, `ARTERY_MARIADB_URL_TOKENS`, and for devices `PG_URL_DEVICES`,
`ARTERY_MYSQL_URL_DEVICES`, `ARTERY_MARIADB_URL_DEVICES`, each a database of its own,
emptied by the tests. Threads race there; no run with `kill -9` was made for this package
on MySQL.

On both, processes signing up, confirming and signing in were also killed with `kill -9` for
90 s, the database server once: no confirmed account was lost, and no session or spent link
was left wrong.

## Module layout

Package `artery-login-sql` (implementation in `devices.blood`, `passkeys.blood`, `schema.blood`, `security.blood`, `store.blood`, `tokens.blood`; tests in `contract_tests.blood`, `devices_tests.blood`, `passkeys_tests.blood`, `race_tests.blood`, `security_tests.blood`, `tokens_tests.blood`).
