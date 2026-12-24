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

The files disappear from the app with the commit, or not at all. Their objects are removed by
the next `sweep`.

## Guarantees

Any number of threads and processes may share the table, each with its own connection. A
`single` collection holds one file, whoever writes at the same time (a partial unique index).
On SQLite, open with a `busy_ms` of seconds.

## Tests

`blood test packages/artery-media-sql`; with `PG_URL` also on PostgreSQL (it drops
`artery_media` and `schema_migrations` there).

## Module layout

Package `artery-media-sql` (implementation in `records.blood`, `schema.blood`; tests in `records_tests.blood`).
