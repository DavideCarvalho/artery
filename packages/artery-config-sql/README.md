# artery.config.sql

Keeps `artery.config` in a SQL database, on Blood's own `sql` package. The rules are
the same as in memory, because both stores share them.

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
| `migrations()` | The tables, for `sql.migrate` |
| `SqlStore.new(encryption)` | A store that encrypts secret values |
| `SqlStore.without_secrets()` | A store that refuses them |
| `write`, `put`, `delete`, `rollback` | Store the next version and its audit rows together |
| `read`, `read_version`, `resolve` | Documents, with `resolve` masking secrets unless allowed |
| `latest_version` | The version number alone, cheap enough to poll |
| `snapshot(request)` | A `MemoryStore` for one of the config MCP tools |
| `list_versions`, `list_scopes`, `list_audit`, `record_reveal` | History and audit |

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
- Events are published after the database confirms the write.
- The fingerprint is worked out when a document is read, not stored: it is a hash that
  includes secret values.

## Deliberately left out

MySQL, tenant keys and importing from another store. The statements were written to
work on PostgreSQL too, but only SQLite is tested.

## Tests

```sh
blood test packages/artery-config-sql
```
