Keeps the documents of [artery.yjs.server](../artery-yjs-server/README.md) in SQLite, PostgreSQL, MySQL or
MariaDB.

```blood
Dep { name: "artery.yjs.sql", caps: [.Clock, .Random] }
```

```blood
let _ = sql.migrate(artery.yjs.sql.migrations(1, sql.Db.dialect()))?        // on MySQL, artery.orm.migrate
provide { artery.yjs.sql.SqlDocuments } { .. }
```

Each change is a row of `artery_yjs`. When a document has more than 100 and somebody opens it, they are made
one. Any number of processes may write and do that at once: a change that is there twice counts once.

| Function | What it does |
| --- | --- |
| `migrations(first, dialect)` | The table. `MIGRATION_COUNT` is 1 |
| `SqlDocuments` | The layer of `artery.yjs.server.Documents` |
| `delete(name)` | Forgets a document. Whoever has it open would send it again |

## Limits

- A document only grows: Yjs keeps the place of what was deleted.
- There are no versions to go back to.

## Tests

`blood test packages/artery-yjs-sql`. With `PG_URL`, `ARTERY_MYSQL_URL_YJS` and `ARTERY_MARIADB_URL_YJS`, each
a scratch database whose tables are dropped, six threads write one document at once.

## Module layout

Package `artery-yjs-sql` (implementation in `sql.blood`; tests in `sql_tests.blood`).
