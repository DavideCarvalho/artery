## Install

It is not part of the `artery.all` bundle. The `package.blood` of the program below:

```blood
Package {
    name: "app"
    entry: "app.main"
    deps: [
        Dep { name: "artery.mysql", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-mysql" }, caps: [.Clock, .Fs, .Net, .Random] }
        Dep { name: "artery.orm", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-orm" }, caps: [.Clock] }
        Dep { name: "artery.diagnostics", source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.1", path: "packages/artery-diagnostics" } }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
    ]
    grants: [
        Grant { via: ["artery.mysql", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["artery.mysql", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
```

It uses `std.sys.Net`, `Dns`, `Poll`, `Clock`, `Random` and `TlsRoots` (which needs `.Fs`).

## A whole program

```blood
namespace app

@derive(sql.Table, sql.Params, artery.orm.Model)
@sql.Table(name: "posts")
struct Post {
    id: i64 = 0
    title: str
}

fn schema() -> Vec<artery.orm.Migration> {
    [artery.orm.new_table(1, "posts") { mut t =>
        t.id()
        t.text("title")
    }]
}

fn write_and_read() needs { sql.Db, std.sys.Clock, std.sys.Stdio, artery.diagnostics.Events }
    fails { sql.Error, artery.orm.MigrationRefused, artery.orm.Rejected } {
    let _ = artery.orm.migrate(schema())?
    let post = artery.orm.create(Post { title: "hello" })?
    let all = artery.orm.query<Post>().count()?
    std.sys.Stdio.eprintln("post ${post.id} written, $all in all")
}

fn run(url: str)
    needs { tls.Tls, std.sys.Net, std.sys.Dns, std.sys.Poll, std.sys.Clock, std.sys.Random, std.sys.TlsRoots, std.sys.Stdio, artery.diagnostics.Events }
    fails { sql.Error, artery.mysql.Error, artery.orm.MigrationRefused, artery.orm.Rejected } {
    provide { artery.mysql.Open(artery.mysql.Config.from_url(url)?) } { write_and_read()? }
}

pub fn main() -> u8 {
    provide { tls.Unaudited, std.sys.Host, artery.diagnostics.Events.Silent } {
        let url = std.sys.Env.var("DATABASE_URL") ?? ""
        let ran: Option<()> = try run(url)
        if ran.is_some() { 0 } else { 1 }
    }
}
```

`DATABASE_URL=mysql://app:secret@127.0.0.1:3306/blog?ssl-mode=disabled` (or `mariadb://`).

An app made by `artery new <name> --mysql` has all of this written.

In tests, `artery.mysql.Scratch(config)` in place of `Open` gives an empty database of its
own, dropped when the block ends. The account needs
``GRANT ALL ON `artery\_scratch\_%`.*``. A test that is killed leaves its database, and a run
an hour later drops it.

`Open` gives the program one pool, closed when the block ends. For threads that share a pool,
`artery.mysql.Pool.open(config)` and `artery.mysql.Pooled(pool)`.

## TLS and passwords

| `ssl-mode` | |
| --- | --- |
| `preferred` (default) | TLS when the server offers it, and then the certificate must be good |
| `required`, `verify_identity` | TLS or nothing; the certificate must be good |
| `disabled` | no TLS |

There is no mode that encrypts without checking. **A server with the certificate it made for
itself is refused by the default**: give `Config.ssl_ca_pem` the authority's PEM text, or say
`ssl-mode=disabled` on a network you trust.

- `mysql_native_password` and `caching_sha2_password`. No other plugin, and never a password
  in the clear.
- `caching_sha2_password` without TLS needs the server's RSA key the first time: set
  `server_public_key`, or `allow-public-key-retrieval=true`. The second takes the key from
  whoever answers, so somebody in between can read the password.
- MariaDB 11.4 has no `caching_sha2_password`: that plugin was tested on MySQL only.

## What the session is set to

`utf8mb4` with `utf8mb4_0900_bin`, time zone `+00:00`, `READ COMMITTED`, strict mode, and
`ANSI_QUOTES,PIPES_AS_CONCAT`: `"name"` is a name and `a || b` joins text, as in PostgreSQL
and SQLite. **Strings take single quotes.** The collation is recent in MariaDB: an older one than tested may not have it.

## Values

| MySQL | `sql.Val` |
| --- | --- |
| integers, `BOOLEAN`, `YEAR` | `Int`. An unsigned `BIGINT` above `i64`'s largest is `Error.Decode` |
| `FLOAT`, `DOUBLE` | `Real` |
| `DECIMAL` (also `SUM` and `AVG` of integers) | `Text`: cast to `SIGNED` or `DOUBLE` to read a number |
| `DATE`, `DATETIME`, `TIMESTAMP`, `TIME`, `JSON` | `Text` |
| text | `Text` |
| `BINARY`, `BLOB`, `BIT` | `Bytes` |

Values travel apart from the SQL, in the binary protocol of prepared statements.

## When things fail

`sql.Error`: `UniqueViolation`, `ForeignKeyViolation`, `Constraint`, `Busy` (deadlock, or a
row lock not given in `lock_timeout_ms`), `Timeout`, `Connection`, `Syntax`, `Usage`,
`Decode`. The server's number and words are in `Mysql.last_server_error()`; they may quote
a value, so think before you log them.

- **Nothing that may have happened is sent twice.** A `Connection` or `Timeout` on a write or a
  commit means it may or may not have happened.
- InnoDB deadlocks even single statements. One outside a transaction that loses was rolled
  back whole, and the driver sends it again, up to five times in all (never a `CALL`). Inside
  a transaction you get `Busy`: run the transaction again.
- A connection the server closed while idle is replaced without an error. After a restart of
  the server the pool makes new ones.
- After `query_timeout_ms` (30 s) the connection is closed. The server may still finish the
  statement: MariaDB is told the same limit; MySQL applies it to `SELECT` only.
- **A deadlock ends your transaction.** The next statement and the commit fail `Transaction`;
  nothing runs outside it by accident.
- **DDL commits.** `CREATE TABLE` inside a transaction commits what came before it; the
  statement fails `Transaction` to say so, though it ran.

## What runs on it

`artery.orm` and every module that keeps data in SQL: `login.sql`, `queue.sql`, `state`,
`media.sql`, `notify.sql`, `chat.sql`, `teams.sql`, `durable.sql`, `config.sql`, `flags.sql`,
`authz.sql` and `payments.sql`.

## How fast

Microseconds for each call, one thread, release build, everything on one Linux machine over
TCP without TLS: the median of three runs of 1000 calls. The machine was busy, so read the
differences roughly. Every server waited for the disk on each commit; MySQL's and MariaDB's
binary log was off, and MySQL has it on by default, which slows writes.

| call | PostgreSQL 16 | MySQL 8.4 | MariaDB 11.4 |
| --- | ---: | ---: | ---: |
| create a row with the ORM | 980 | 1695 | 1603 |
| read one by key | 56 | 60 | 58 |
| read 20 rows | 40 | 33 | 34 |
| `queue.sql.push` | 1003 | 1344 | 1242 |
| take and finish a job | 2149 | 3295 | 2815 |
| `Cache.write` | 1267 | 1492 | 1216 |
| `Cache.read` | 24 | 26 | 47 |
| `Limit.allow` | 1067 | 1366 | 1228 |
| lock, then release | 2306 | 2867 | 3275 |

Reads are alike. Writes are up to about 1.7 times as slow: MySQL has no `RETURNING`, so a row
written is read back with a second statement in a transaction.

## Limits

- `max_packet` (64 MB) bounds one message either way, and the server's `max_allowed_packet`
  applies too. Messages over 16 MB are split and put together.
- `max_result` (256 MB) bounds one result. Results are read whole: there is no cursor.
- IPv4 only. No Unix socket, compression, `LOAD DATA LOCAL` (never), or `CALL` result sets
  beyond the last.
- `sql.migrate` refuses MySQL: use `artery.orm.migrate`.

## Tests

```sh
blood test packages/artery-mysql          # no server: protocol, a lying server, fuzzing
ARTERY_MYSQL_URL=mysql://... ARTERY_MARIADB_URL=mariadb://... blood test packages/artery-mysql
```

The server tests create and drop tables named `live_*`. Also read by them:
`ARTERY_MYSQL_CA` (path of the authority's PEM; a certificate of another authority is
expected beside it as `<path>.other`), `ARTERY_MYSQL_NATIVE` (password of an account
`artery_native` using `mysql_native_password`), and an account `artery_open` with no password
must exist. Both need `SELECT` on the database of the address. On MySQL without TLS the address needs
`allow-public-key-retrieval=true`, or the client refuses to send a password before the server can
say it is wrong. The test of full `caching_sha2_password` needs `RELOAD`, to make the server
forget passwords.

The protocol was written from the MySQL and MariaDB documentation. Checked against both
servers: the handshake, `mysql_native_password`, TLS 1.3, prepared statements and the binary
rows, the types above, packets past 16 MB, errors, transactions, savepoints and a deadlock.
Against MySQL only: `caching_sha2_password`, short and full, with RSA and with TLS, and the
switch between plugins.

## Module layout

Package `artery-mysql` (implementation in `auth.blood`, `config.blood`, `conn.blood`, `error.blood`, `layer.blood`, `pool.blood`, `scratch.blood`, `transport.blood`, `wire.blood`; tests in `hostile_tests.blood`, `live_tests.blood`, `wire_tests.blood`).
