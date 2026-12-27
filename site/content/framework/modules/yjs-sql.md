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

## Versions

Copies of a document to look at and go back to. They have a table of their own, for the apps that want it:

```blood
artery.yjs.sql.version_migrations(2, sql.Db.dialect())
```

```blood
let version = artery.yjs.sql.keep_version("plan", "Sent to Ana", "Bia")?
let latest = artery.yjs.sql.versions("plan", 0, 20)?
let found = artery.yjs.sql.restore("plan", version.id, "Bia")?
```

`restore` changes the document for whoever has it open, at once. What they are writing at that moment stays,
and what the document was becomes a version too, so going back can be undone.

To keep versions by themselves, call `keep_changed` from a [job that runs by the clock](../artery-cron/README.md).
It keeps one of each document that changed since the last time and gives their names, which is also when to
put their text in a search:

```blood
for name in artery.yjs.sql.keep_changed()? {
	let document = artery.yjs.read(artery.yjs.server.Documents.load(name)?)?
	index(name, document.text("default"))?
}
```

| Function | What it does |
| --- | --- |
| `keep_version(document, title, author)` | Keeps the document as it is now. With a title it stays until you delete it |
| `keep_changed()` | Keeps those that changed since the last call, without a title |
| `versions(document, before, limit)` | The newest first: `id`, `at_ms`, `title`, `author`, `bytes`. `before` is the last id of the page before, or 0 |
| `version(document, id)` | What it was, for `artery.yjs.read` |
| `restore(document, id, author)` | Goes back to it. False when there is none |
| `thin_versions(before_ms)` | Of those without a title that are older, leaves the last of each day (UTC) |
| `delete_version(document, id)`, `delete_versions(document)` | Deletes one, or all. `delete` leaves them |
| `version_migrations(first, dialect)` | The tables. `VERSION_MIGRATION_COUNT` is 1 |

## Limits

- A document only grows: Yjs keeps the place of what was deleted. Going back adds to it too.
- Each version is a whole copy. Use `thin_versions`.
- Who may see or restore a version is for your controller to say.

## Tests

`blood test packages/artery-yjs-sql`. With `PG_URL`, `ARTERY_MYSQL_URL_YJS` and `ARTERY_MARIADB_URL_YJS`, each
a scratch database whose tables are dropped, six threads write one document at once.

## Module layout

Package `artery-yjs-sql` (implementation in `sql.blood`, `versions.blood`; tests in `sql_tests.blood`).
