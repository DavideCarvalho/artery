## Tests

```sh
blood test packages/artery-login-sql
PG_URL=postgres://user:password@localhost/scratch blood test packages/artery-login-sql
```

With `PG_URL` the PostgreSQL tests **drop** the login tables and `schema_migrations` of that
database. Without it they pass without doing anything.

## Module layout

Package `artery-login-sql` (implementation in `schema.blood`, `store.blood`; tests in `contract_tests.blood`, `race_tests.blood`).
