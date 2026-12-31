Keeps the chats of [`artery.chat`](../artery-chat) in SQLite, PostgreSQL, MySQL or MariaDB, so that they outlive
the process and are shared by every process on the database.

```blood
pub fn set_up() -> () needs { sql.Db } fails { sql.Error } {
    let _ = sql.migrate(artery.chat.sql.migrations(1, sql.Db.dialect()))?
}
```

In `package.blood`, next to what [artery.chat](../artery-chat/README.md#install) lists:

```blood
Package {
    name: "app"
    deps: [
        Dep { name: "artery.chat", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-chat" }, caps: [.Random] }
        Dep { name: "artery.chat.sql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.30.0", path: "packages/artery-chat-sql" }, caps: [.Clock, .Random] }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
}
```

Then, where the [program of artery.chat](../artery-chat/README.md#a-complete-program) provides
`artery.chat.ChatStore.Memory`, provide a database and this layer over it:

```blood
pub fn main() -> u8 {
    provide { std.sys.Host } {
        try {
            provide { sql.sqlite.Open("chats.db", sql.sqlite.OpenOptions {}) } {
                set_up()?
                provide { artery.chat.sql.SqlChats } {
                    let found = artery.chat.ChatStore.load("nobody")?
                    if found is .None { std.sys.Stdio.eprintln("ready") }
                }
            }
            0
        } catch {
            _ => {
                std.sys.Stdio.eprintln("cannot open the chats")
                1
            }
        }
    }
}
```

With MySQL or MariaDB, provide [`artery.mysql`](../artery-mysql) in place of `sql.sqlite.Open`
and create the table with `artery.orm.migrate`; an app made by `artery new --mysql` puts
`artery.chat.sql.migrations` in its `with_library` list.

With PostgreSQL, provide `sql.pg.Pooled(pool)` in place of `sql.sqlite.Open`. **Blood's TLS and
cryptography are unaudited**: do not rely on them for a database across a network.

## The table

`artery_chats(id, owner, version, data)`. `owner` is a hash of the tenant and the actor, `id` is
that hash and the chat id, and `data` is the chat as JSON, with the text of the messages and the
inputs and results of the tools. Protect and delete it as you would the messages: nothing here
removes a chat.

A save is one `INSERT ... ON CONFLICT DO NOTHING` or one `UPDATE ... WHERE version = ?`, which is
what makes an approved action run once across processes. Do not provide the layer inside a
transaction of your own: the approval must be committed before the action runs.

## Tests

`blood test packages/artery-chat-sql` runs on SQLite. With `PG_URL` set to a **scratch** database,
whose tables the tests drop, it also runs on PostgreSQL:

```sh
PG_URL=postgres://user:password@127.0.0.1:5432/scratch blood test packages/artery-chat-sql
```

With `ARTERY_MYSQL_URL_CHAT` or `ARTERY_MARIADB_URL_CHAT`, each a database of the test's own,
the same runs on MySQL or MariaDB.

## Module layout

Package `artery-chat-sql` (implementation in `schema.blood`, `store.blood`; tests in `pg_tests.blood`, `store_tests.blood`).
