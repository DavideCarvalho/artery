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

## Tests

```sh
blood test packages/artery-login-sql
PG_URL=postgres://user:password@localhost/scratch blood test packages/artery-login-sql
PG_URL_SECURITY=postgres://user:password@localhost/scratch2 blood test packages/artery-login-sql
```

`PG_URL_SECURITY` must be another database. With these, the PostgreSQL tests **drop** the login tables and `schema_migrations` of that
database. Without it they pass without doing anything.

## Module layout

Package `artery-login-sql` (implementation in `schema.blood`, `security.blood`, `store.blood`; tests in `contract_tests.blood`, `race_tests.blood`, `security_tests.blood`).
