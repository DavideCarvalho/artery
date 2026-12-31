## Install

It is not part of the `artery` package. See [Server](/docs/modules/server/#install)
for a `package.blood` with the dependencies and permissions.

## Usage

```blood
provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) } {
    let _ = sql.migrate(artery.config.sql.migrations())?

    let keys = artery.encryption.Encryption.aes_256_gcm("config", [app_key])?
    let store = artery.config.sql.SqlStore.new(keys)
    let _ = store.put(scope, "db.password", .Str("..."), PutFlags { secret: true }, context)?
    let config = store.resolve(scope, false)?
}
```

## Public API

| Function | What it does |
| --- | --- |
| `migrations()`, `migrations_from(first)` | The tables of SQLite and PostgreSQL, for `sql.migrate` |
| `migrations_for(first, dialect)` | The tables of the database you name, MySQL included |
| `SqlStore.new(encryption)` | A store that encrypts secret values |
| `SqlStore.without_secrets()` | A store that refuses them |
| `write`, `put`, `delete`, `rollback` | Store the next version and its audit rows together |
| `read`, `read_version`, `resolve` | Documents, with `resolve` masking secrets unless allowed |
| `latest_version` | The version number alone, cheap enough to poll |
| `snapshot(request)` | A `MemoryStore` for one of the config MCP tools |
| `list_versions`, `list_scopes`, `list_audit`, `record_reveal` | History and audit |

## MySQL and MariaDB

Provide [`artery.mysql`](../artery-mysql) in place of `sql.sqlite.Open`, and make the tables
with `artery.orm.migrate` (`sql.migrate` refuses MySQL). To the `package.blood` of [Server](/docs/modules/server/#install), add:

```blood
Dep { name: "artery.mysql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.29.0", path: "packages/artery-mysql" }, caps: [.Clock, .Fs, .Net, .Random] }
Dep { name: "artery.orm", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.29.0", path: "packages/artery-orm" }, caps: [.Clock] }
```

`artery.mysql` needs `tls` with `.Fs` and
`tls.io` with `.Fs` and `.Net`, which `artery.server`'s grants already give. In an app without
`artery.server`, add:

```blood
Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
```

Then:

```blood
let steps = artery.config.sql.migrations_for(1, sql.Db.dialect())
let _ = artery.orm.migrate(artery.orm.with_library(steps, []))?
```

The same code works on SQLite and PostgreSQL. Tested on MySQL 8.4 and MariaDB 11.4.

- There, `app` has at most 191 characters; a longer one is refused with
  `StoreError.TooLong` and nothing is written. `environment` and `label` have at most 128
  on every database.
- Names are compared byte by byte: `shop`, `Shop`, `shóp` and `shop ` are four apps.
- Values, messages and actors have no limit of the store's (`LONGTEXT`); the server's
  `max_allowed_packet` bounds one document.
- A write that loses a deadlock is run again. Inside a transaction of your own it fails
  `sql.Error.Busy`, and the transaction is over.

## MCP tools

`artery.config.config_tools` answer from a `MemoryStore`. `snapshot` copies into one what a
request reads:

```blood
artery.config.call_config_tool(store.snapshot(request)?, request)
```

For `config_list_scopes` that is each scope's current version; for the other tools, the
whole history and audit of the named scope, so a long history costs on every call. Secret
values are opened into the copy and the tools mask them; no `secret_read` is published, so
do not use the copy for anything else.

## Secrets

- A secret value is encrypted before it reaches the database, and tied to its app,
  environment, label and key. Copied to another place, it does not open.
- The audit trail records that a secret changed, never its value.
- To rotate, put the new key first: `aes_256_gcm("config", [new, old])`. Old versions
  still open, and everything written from then on uses the new key.
- Without a key, writing a secret fails `KeyRequired` and stores nothing.
- Lose the key and the secrets are gone. The other values still are in the database,
  but a document with a secret does not load without its key.

Encryption relies on Blood's `std.crypto`, which is pre-alpha and unaudited. Do not
trust it with production secrets yet.

## Behaviour

- Two writers of the same scope never overwrite each other. The one that comes second
  starts over from the version the first stored, up to 5 times, then fails `Conflict`.
- Audit rows are numbered in the order they are stored, also when reveals and writes
  arrive together.
- Events are published after the database confirms the write.
- The fingerprint is worked out when a document is read, not stored: it is a hash that
  includes secret values.

## Deliberately left out

Tenant keys and importing from another store.

## Tests

```sh
blood test packages/artery-config-sql
```

That runs on SQLite. The same tests and the races run on each server whose address is given:
`PG_URL`, `ARTERY_MYSQL_URL_CONFIG`, `ARTERY_MARIADB_URL_CONFIG`, each a database of the
test's own, whose tables it drops.

## Module layout

Package `artery-config-sql` (implementation in `codec.blood`, `shared.blood`, `store.blood`; tests in `race_tests.blood`, `shared_tests.blood`, `store_tests.blood`).
