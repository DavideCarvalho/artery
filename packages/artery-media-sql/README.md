# artery.media.sql

The records of [`artery.media`](../artery-media) in SQLite, PostgreSQL, MySQL or MariaDB
(with [`artery.mysql`](../artery-mysql); create the table with `artery.orm.migrate`).

```blood
let _ = sql.migrate(artery.media.sql.migrations(1, sql.Db.dialect()))?     // an app with no other tables
provide { artery.media.sql.SqlRecords } { .. }
```

In an app made by `artery new`, add it in `migrations.blood` to the library migrations of
`with_library`, **with a number after the last one you have** (`MIGRATION_COUNT` is 1):

```blood
for files in artery.media.sql.migrations(4, dialect) { library.push(files.clone()) }
```

The starter does not have the table: add that line and the two `Dep`s yourself.

```
Dep { name: "artery.media" }
Dep { name: "artery.media.sql", caps: [.Clock, .Random] }
```

`SqlRecords` needs `sql.Db`, `std.sys.Clock` and `std.sys.Random`. **Do not provide it inside a
transaction of your own**: a row has to be there before its object is written.

## Uploads that resume

A second table, for [uploads that resume](../artery-media#uploads-that-resume), with a number of
its own after your last (`UPLOAD_MIGRATION_COUNT` is 1). An app that does not use them needs
neither the table nor a change.

```blood
for files in artery.media.sql.upload_migrations(5, dialect) { library.push(files.clone()) }
provide { artery.media.sql.SqlUploads } { .. }
```

`SqlUploads` needs `sql.Db`.

## Deleting an owner in your transaction

```blood
sql.tx_write { mut tx => forget(tx.id(), user_id)? }?

fn forget(tx: u64, user_id: u64) -> () needs { sql.Db } fails { sql.Error } {
    provide { sql.InTx(tx) } {
        // .. delete the user ..
        let _ = artery.media.sql.release_owner("users", user_id)?
    }
}
```

The number it answers counts records, the sizes of pictures among them.

The files disappear from the app with the commit, or not at all. Their objects are removed by
the next `sweep`.

## The list of files

`SqlIndex` answers `artery.media.MediaIndex` from the same table: the files of one app, newest
first, for [the dashboard](../artery-media-ui) and for other apps. It needs only `sql.Db` and no
migration.

```blood
provide { artery.media.sql.SqlRecords, artery.media.sql.SqlIndex } { .. }
```

- Only ready files. The sizes made of a picture are not in the list.
- Filters by owner type, owner id and collection combine. A name that cannot be one gives no files.
- At most 100 files a page. `after` takes `next` of the page before; anything else gives an empty
  page.
- `count` and `bytes` are of all the app's ready files, whatever the filters say.

Each page reads every ready file of the app, to count them and to sort, so its time grows with
the number of files. With 50,000 rows in SQLite (40,000 of this app) a page of 50 took 13 to
48 ms in a release build, and 62 to 225 ms in a test build.

## Files of several apps

One app can keep files for others: the app `billing` owner `users` is stored as
`billing.users`. An owner type without a dot is this app's own. `artery.media.answer_for(app, ..)`
and `SqlIndex` give an app its own files and nothing else: no filter, name or cursor reaches
another's. Nothing about the table or the object keys changes.

## Guarantees

Any number of threads and processes may share the table, each with its own connection. A
`single` collection holds one file, whoever writes at the same time (a partial unique index).
On SQLite, open with a `busy_ms` of seconds.

## Tests

`blood test packages/artery-media-sql`; with `PG_URL` also on PostgreSQL (it drops
`artery_media` and `schema_migrations` there).

MySQL and MariaDB: `ARTERY_MYSQL_URL_MEDIA`, `ARTERY_MARIADB_URL_MEDIA`, each a database of
its own, emptied by the test.

The uploads run by themselves on SQLite, and with `ARTERY_PG_URL_UPLOADS`,
`ARTERY_MYSQL_URL_UPLOADS`, `ARTERY_MARIADB_URL_UPLOADS`: other databases than the ones above,
since the tests run at once.
