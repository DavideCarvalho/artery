## Install

It comes with the whole framework. A project that uses it also names `sql` and a
database driver, so its `package.blood` differs a little from the one in
[Getting started](/docs/start/):

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.all"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.31.0", path: "packages/artery-all" }
            caps: [.Clock, .Random]
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }
        Grant { via: ["artery.all", "artery.authkit"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-authkit" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.chat"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-chat" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.crypto"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-crypto" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.encryption"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-encryption" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.hash"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-hash" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.web"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-web" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
    ]
}
```

Only the driver may touch the disk. Then run `blood pkg lock`.

It works on SQLite, PostgreSQL, MySQL and MariaDB, and its tests ran on all four. For PostgreSQL use Blood's
`sql.pg` instead of `sql.sqlite`:

```blood
Dep { name: "pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }
Dep { name: "sql.pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }
```

with `Grant { via: ["sql.pg", "tls"], source: .Blood, caps: [.Fs] }` and
`Grant { via: ["sql.pg", "pg", "tls.io"], source: .Blood, caps: [.Fs, .Net] }`. Then provide
`sql.pg.Open(config)`, and pass `.Postgres` to `create_table` and the other migrations.

`provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) }` around your program
opens a file. Tests use
`sql.sqlite.Memory`, after a clock: `provide { std.sys.Random.Fixed, std.sys.Clock.Test, sql.sqlite.Memory }`.

## MySQL and MariaDB

With [`artery.mysql`](../artery-mysql): provide `artery.mysql.Open(config)` and pass `.Mysql`
to `create_table` and the other migrations. The ORM's whole test suite passes on MySQL 8.4
and MariaDB 11.4. What differs:

- **Migrate with `artery.orm.migrate`** (or `db:migrate`): `sql.migrate` refuses MySQL.
- **A schema change cannot be undone.** Each `CREATE` or `ALTER` commits by itself. When a
  migration stops after its first statement, it is written down as unfinished and nothing
  runs it again: `db:status` shows it, and the message says which statement. Put the database
  right by hand, then `db:forget <number>`. A migration made only of `INSERT`, `UPDATE` and
  `DELETE` is undone as a whole, as elsewhere.
- A second copy of the app that migrates at the same time waits 10 s, then fails.
- **Text is compared byte by byte** in tables made here (`utf8mb4_0900_bin`): `A`, `a` and
  `a ` differ, as on PostgreSQL. A table you write by hand takes the database's collation,
  which usually ignores case.
- **A `str` column takes any length and no index** (`LONGTEXT`), unless it is a key, unique
  or has a default (then `VARCHAR(255)`). To index one later, say its size where it is made:
  `t.text("title", length: .Some(200))`, or `@sql.Table(sql_type: "VARCHAR(200)")` on the
  field, before `add_index`.
- `UPDATE ... SET a = b, b = a` uses the new `a` for `b`: MySQL sets left to right.
- `sql.asc` and `sql.desc` write `NULLS LAST`, which MySQL lacks. `Select.order_by` rewrites
  it; in SQL of your own write the order out.
- `create` and `save` are two statements in one transaction: MySQL has no `RETURNING`.
- `raw` SQL is yours: keys are not `TEXT`, and a column's `REFERENCES` is ignored by MySQL
  (write `FOREIGN KEY (...) REFERENCES ...`).

`artery new <name> --mysql` writes an app set up for this.

### Deadlocks

MySQL and MariaDB break a deadlock by rolling one transaction back. A single statement
outside a transaction is sent again by the driver. Inside a transaction the statement fails
`sql.Error.Busy` and nothing the transaction wrote is left. In a controller, the model methods
(`Post.create`, `post.save()`) answer that with a 500, as any failure of the database: the
person can send again. To run the transaction again by itself, put it in a function that
fails `sql.Error` and call it so:

```blood
// `place` does its writes inside `provide { artery.orm.Atomic() }`.
let id = artery.orm.again_when_busy({ => try place(cart) })?
```

Five tries. What `place` does outside the database, such as sending an e-mail, is done again
too. Inside a transaction of yours it cannot start over and fails `Busy`: run the outer one
again. On PostgreSQL and SQLite the function runs once. `artery.queue.sql`, `login.sql` and
`notify.sql` do this for their own transactions.

## Models

```blood
@derive(sql.Table, sql.Params, Eq, Show)
@sql.Table(name: "users")
struct User {
    id: i64 = 0
    email: str
    created_at: i64 = 0
    updated_at: i64 = 0
    deleted_at: Option<i64> = .None
}

impl artery.orm.Model for User {
    fn created_at_column() -> str { "created_at" }
    fn updated_at_column() -> str { "updated_at" }
    fn deleted_at_column() -> str { "deleted_at" }

    fn before_save(mut row: User, _ctx: artery.orm.SaveContext) -> () fails { artery.orm.Rejected } {
        if !row.email.contains("@") {
            fail artery.orm.Rejected { reason: "not an email" }
        }
    }
}
```

Every method has a default, so `impl artery.orm.Model for User {}` is enough. Naming a
column turns its feature on: timestamps are milliseconds, and a model with a deleted
column is marked instead of removed. A primary key of `0` is left to the database.

## Reading

```blood
let ana = artery.orm.find<User, i64>(1)?
let page = artery.orm.query<User>()
    .where(sql.like(User.c().email, "%@example.com"))
    .order_by(sql.asc(User.c().email))
    .paginate(1, 20)?
```

| Function | What it does |
| --- | --- |
| `find`, `find_opt`, `find_by`, `find_many` | Rows by primary key or by one column |
| `query<T>()` | A query to narrow with `where`, `where_any`, `order_by`, `limit`, `offset` |
| `with_trashed`, `only_trashed` | Include soft deleted rows, or see only those |
| `all`, `first`, `first_or_fail`, `exists`, `count` | Run it |
| `sum`, `avg`, `min`, `max`, `pluck` | One column of the matching rows |
| `paginate(page, per_page)` | Rows, totals and page links |
| `search(typed, columns)`, `latest_page(page, per_page)`, `newest_page(page, per_page)` | A list a person pages and searches (below) |
| `matching(typed)` | Full-text search, best first (below) |
| `after(key, limit)`, `for_each_chunk(size)` | Walk a large table by key, without counting |

## A list with pages and search

```blood
@derive(artery.Input)
struct PostsQuery {
    q: str = ""
    page: str = "1"
}

fn list_posts(query: PostsQuery) -> artery.orm.Page<Post> fails { artery.Failure } {
    Post.query().search(query.q, ["title", "body"]).latest_page(query.page, 20)?
}
```

`Page` is JSON: `rows`, `page`, `last_page`, `total`, `per_page`, `first_item`, `last_item`,
`has_more`, `has_previous`.

- `search(typed, columns)` keeps rows where one of the text columns contains what was typed.
  `%`, `_` and `\` are characters like any other. Spaces around it are dropped, an empty search
  keeps every row, and only the first 100 characters count. It matches in either case, but on
  SQLite only for `a` to `z`: `é` does not find `É` there. A column that is not there, or holds
  numbers, is an error.
- `latest_page(page, per_page)` orders by the primary key, the highest first, which is the order the
  rows were added in. The database reads the page and no more: with 50,000 rows on SQLite, 0.05 ms
  where `newest_page` took 28. It is for a key that counts up, as `id` does.
- `newest_page(page, per_page)` does the same, but orders by `created_at` (when the model has it) and then by
  primary key, so pages do not shuffle rows that were made together. `page` may be a number or
  the text of `?page=`: nothing, zero, a negative number or a word is page 1, and a page past the
  end is the last one. A literal needs its type: `newest_page(1u64, 20)`. An `order_by` already on
  the query weighs more. It sorts the whole table on SQLite, with an index too; on PostgreSQL and
  MySQL, index `created_at` and `id` together. Use it when rows come with dates of their own.
- The count and the rows are two queries. A row added while a person reads page 1 moves the
  others down, so page 2 may show one of them again.

### What it costs

A search reads every row and lowers the text of each, and each page also counts the matching
rows. Measured once, on a shared machine, rows of a short title and about 500 characters of body,
20 to a page:

| | 100 000 rows | 1 000 000 rows |
| --- | --- | --- |
| SQLite, page 1 | 0.07 s | 0.4 s |
| SQLite, a search | 0.3 to 0.6 s | 2 s |
| PostgreSQL, page 1 | 0.04 s | 0.4 s |
| PostgreSQL, a search | 0.1 s | 1.6 to 2.6 s |

On PostgreSQL an index of trigrams answers a search for something rare at once (4 ms in the
same table; a word that half the rows have still took about 1 s):

```blood
artery.orm.raw(7, "posts_search_trgm", up: "CREATE EXTENSION IF NOT EXISTS pg_trgm", down: "SELECT 1"),
artery.orm.raw(8, "posts_title_search", up: "CREATE INDEX posts_title_search ON posts USING gin (lower(title) gin_trgm_ops)", down: "DROP INDEX posts_title_search"),
artery.orm.raw(9, "posts_body_search", up: "CREATE INDEX posts_body_search ON posts USING gin (lower(body) gin_trgm_ops)", down: "DROP INDEX posts_body_search"),
artery.orm.raw(10, "posts_newest", up: "CREATE INDEX posts_newest ON posts (created_at, id)", down: "DROP INDEX posts_newest"),
```

Index every column the search names, or PostgreSQL reads the whole table anyway. The user of
the database must be allowed to create the extension. SQLite has no index that helps a search
for text in the middle of a value. For words, use the full-text search below.

## Full-text search

`search` finds text anywhere, inside a word too, and reads every row. A full-text index finds
whole words, at once, on a large table. Say what to index in a migration:

```blood
artery.orm.new_table(1, "posts") { mut t =>
    t.id()
    t.text("title")
    t.text("body")
    t.full_text(["title", "body"])
    t.created_at()
}
```

and search with `matching` where you had `search`:

```blood
fn list_posts(query: PostsQuery) -> artery.orm.Page<Post> fails { artery.Failure } {
    Post.query().matching(query.q).latest_page(query.page, 20)?
}
```

For a table that exists, with its rows:

```blood
artery.orm.change_table(2, "posts") { mut t => t.full_text(["title", "body"]) }
```

It rolls back. `t.drop_full_text(["title", "body"])` removes it: say what it was, as for
`drop_index`. To change an index, drop it and make it again in one migration. Drop it too before
you rename or drop one of its columns. `artery make:crud Post title:str body:text --full-text`
writes the migration and the controller above.

### What a search finds

- Every word typed, in any of the columns. The last one also as a beginning, for a search as
  somebody types. `dog runn` finds "running dog"; `runn dog` does not.
- With or without accents, in either case: `acao` finds `Ação`.
- What a person types is never syntax. Quotes, `-`, `*`, `AND`, `NEAR(`, emoji and the rest are
  words or nothing. Only the first 10,000 characters count.
- An empty search keeps every row. One with no letter or digit (`"--"`, an emoji) finds nothing.
- Best first, then the newest. A word in the first column counts more. An `order_by` written
  before `matching` weighs more than that.

It works with `where`, soft deletes, `newest_page`, `paginate`, `count`, `exists`, `first`,
`pluck`, `sum` and the others, `update_all`, `delete_all`, and `for_each_chunk` and `after` (these
two go by primary key). It does not work inside `preload_where` or `where_has`: the query fails.

The words marked, for a list of results:

```blood
artery.orm.excerpt(post.body, query.q)   // ...the <mark>running</mark> dog...
```

About 160 characters, or as many as `length:` says. It returns HTML: everything is escaped except its own `<mark>`, so a page may put it in as it is.
It reads the text you give it, so it works on every database, and it does not mark a word that
matched only by stemming.

### Languages

Without a language there is no stemming. `t.full_text(["title"], language: "english")` makes
`run` find "running".

| `language:` | SQLite | PostgreSQL | MySQL, MariaDB |
| --- | --- | --- | --- |
| `"english"` | stems | stems | no stemming |
| `"portuguese"` and the other names PostgreSQL has | no stemming | stems | no stemming |

On PostgreSQL a stemmed index also keeps the words as written, without accents. Stemmers read
accents: `corrida` finds "corridas", but a plural typed without its accent (`acoes`) finds only
`ações` itself, not `ação`.

### What each database does

| | What the migration makes | Order of the results |
| --- | --- | --- |
| SQLite | tables `posts_fts` and `posts_fts_first` (FTS5) kept by triggers, so writes from other programs are indexed too | how many of the first six words the first column has, then the newest. This SQLite has no relevance score |
| PostgreSQL | a stored column `artery_fts` and a GIN index. No extension is needed | `ts_rank`, then the newest |
| MySQL, MariaDB | stored columns `artery_fts` and `artery_fts_first`, each with a `FULLTEXT` index | relevance, the first column four times, then the newest |

- **MySQL and MariaDB find no row of a transaction that has not committed.** A test that writes
  and searches inside one finds nothing.
- The two letters `zq` are stored before each word there, so that short words (`de`, `a`) and
  stop words (`the`) are indexed whatever the server's settings, up to
  `innodb_ft_min_token_size = 3`, the default. A word over 82 characters is not found.
- The index takes room, and on MySQL and MariaDB the columns are a second copy of the text.
  An `INSERT INTO posts VALUES (..)` of your own that names no column fails there.
- Making the index on a table with rows stops writes to it until it is done. A MySQL or MariaDB
  migration stopped half way is left marked, as any other: `ALTER TABLE posts DROP COLUMN
  artery_fts, DROP COLUMN artery_fts_first`, then `artery db:forget <number>`, then migrate.
  If it stopped before the columns were there, only forget it.
- PostgreSQL indexes the first 100,000 characters of each column, and takes the accents from the
  Latin letters up to `ž` (U+017F). On SQLite and PostgreSQL `ø` and `ł` are letters of their own:
  `o` does not find `ø`.
- Chinese, Japanese and Thai are written without spaces, and are not cut into words: a search
  finds them only from the start of a run of text.
- SQLite needs an integer primary key. It is `id` unless you say `key:`. One index to a table, and
  a table name of at most 46 characters.

### Speed

100,000 rows of a title and about 500 characters of text, a page of 20 with its count
(`newest_page`), release build, on a shared machine. `search` → `matching`:

| Rows found | SQLite | PostgreSQL | MySQL 8.4 | MariaDB 11.4 |
| --- | --- | --- | --- | --- |
| none | 215 → 0.1 ms | 330 → 0.1 ms | 570 → 0.1 ms | 330 → 0.2 ms |
| 5 | 365 → 0.2 ms | 400 → 0.5 ms | 1070 → 3 ms | 790 → 0.7 ms |
| 1,000 | 440 → 2 ms | 440 → 3 ms | 560 → 7 ms | 350 → 7 ms |
| 12,000 | 375 → 35 ms | 290 → 30 ms | 520 → 80 ms | 390 → 110 ms |
| 99,000 (nearly all) | 205 → 250 ms | 220 → 180 ms | 180 → 1700 ms | 240 → 1340 ms |

A word that nearly every row has is the bad case: every match is ranked. Making the index on
those rows took 15 s on SQLite, 39 s on PostgreSQL, 29 s on MySQL and 18 s on MariaDB. The query
plans of all four read the full-text index.

## Writing

| Function | What it does |
| --- | --- |
| `create`, `save`, `delete` | One row, with hooks, timestamps and an event |
| `save_changes(before, after)` | Writes only the columns that differ |
| `changed_columns`, `is_dirty`, `refresh` | Compare two versions, or read the stored one |
| `first_or_new`, `first_or_create`, `update_or_create` | Look first, then write |
| `create_many`, `save_many`, `fetch_or_create_many` | Many rows, all or nothing |
| `restore`, `force_delete`, `is_trashed` | Soft deleted rows |
| `update_all`, `delete_all` on a query | One statement for many rows. Hooks do not run |

`first_or_create` needs a unique constraint on what it searches. If another writer gets
there first, it returns their row.

## Relations

A relation is a function of the model:

```blood
fn User.posts() -> artery.orm.HasMany<User, Post> { artery.orm.has_many("user_id") }
fn Post.author() -> artery.orm.BelongsTo<Post, User> { artery.orm.belongs_to("user_id") }
fn Post.tags() -> artery.orm.ManyToMany<Post, Tag> { artery.orm.many_to_many("post_tag", "post_id", "tag_id") }
```

Ask for relations in the query, at as many levels as you need:

```blood
let users = artery.orm.query<User>()
    .preload_where(User.posts(), artery.orm.query<Post>().preload(Post.tags()))
    .paginate(1, 20)?

for user in users.rows {
    let email = user.row.email.clone()
    for post in User.posts().of(user)? {
        let tags = Post.tags().of(post)?
    }
}
```

Each relation costs one query per 500 rows (two through a middle table), so there is no
N+1. Nothing loads by itself: reading a relation you did not ask for fails with
`sql.Error.Usage`.

| Function | What it does |
| --- | --- |
| `has_one`, `has_many`, `belongs_to`, `many_to_many`, `has_many_through` | Declare a relation |
| `preload(relation)` | Bring every related row along |
| `Book.author().each(books)?` | The parent of each, in order, with one query. For a GraphQL field |
| `preload_where(relation, query)` | Bring some, in an order, with relations of their own |
| `preload_count(relation)` | Bring only how many. Read it with `count_of(row)` |
| `load_for(rows)` | Run the preloads of a query for rows you already have |
| `relation.of(row)` | Read what was preloaded: an `Option` or a `Vec` |
| `load`, `load_where` | Load one relation for a list, without `preload` |
| `query_for(row)` | The related rows of one row, as a query |
| `load_count` | How many each row has |
| `where_has`, `where_missing` | A filter: rows with, or without, a related row |
| `attach`, `detach`, `sync` | The links of a many to many relation |

## Transactions

```blood
provide { artery.orm.Atomic() } {
    let post = artery.orm.create(Post { user_id: ana.id, title: "Hello" })?
    let _ = Post.tags().sync(post, [1i64, 2])?
}
```

A failure that leaves the block undoes everything in it. Only a failure does: `return`
commits. Blocks nest, and an inner one can fail alone. Events wait for the commit and are
dropped if there is none.

A closure uses the database of the place where it was written, so call `provide` around
the code itself, not around a closure that comes from outside.

## Migrations

A migration says what changes, and stays as written:

```blood
fn migrations(dialect: sql.Dialect) -> Vec<artery.orm.Migration> {
    artery.orm.with_library(artery.login.sql.migrations(1, dialect), [
        artery.orm.new_table(2, "posts") { mut t =>
            t.id()
            t.text("title")
            t.boolean("published", default: .Some(false))
            t.belongs_to("user_id", "artery_users")
            t.created_at()
        },
        artery.orm.change_table(3, "posts") { mut t =>
            t.text("slug", default: .Some(""))
            t.index(["slug"])
        },
        artery.orm.raw(4, "title_index", up: "CREATE INDEX posts_lower ON posts (lower(title))", down: "DROP INDEX posts_lower"),
    ])
}
```

`migrations.blood` names no database: the SQL is written for the one in use when it runs.
The list ends as `sql.Migration`s and runs through `sql.migrate`, so a migration that ran is
checked against its checksum and must not be edited.

| In the block | Column or change |
| --- | --- |
| `t.id()` | The primary key, a number the database gives |
| `t.text`, `t.integer`, `t.boolean`, `t.float`, `t.bytes` | A column. Options: `optional: true`, `default: .Some(..)`, `unique: true` (not for booleans; bytes have no default) |
| `t.belongs_to("user_id", "users")` | A key of another table, with its index. Deleting that row deletes this one; with `optional: true` it empties the column. `key: "id"` names the other column |
| `t.created_at()`, `t.timestamps()`, `t.soft_deletes()` | `created_at`; with `updated_at`; `deleted_at`, all milliseconds |
| `t.index([..])`, `t.unique([..])` | Indexes, named `<table>_<columns>_index` or `_unique` |
| `t.rename(old, new)`, `t.drop(column)` | In `change_table` |
| `t.drop_index([..])`, `t.drop_unique([..])` | In `change_table`. Do this before dropping a column that has an index |

A column added by `change_table` needs `default:` or `optional: true`, for the rows that are
there. A new `belongs_to` must be optional.

| Function | What it does |
| --- | --- |
| `migrate(list)` | Runs what has not run. A changed or out of order migration is refused by name |
| `status(list)` | `Applied`, `Pending`, `Changed`, `Missing` (ran, not in the list) or `Late` (older than one that ran) |
| `rollback(list, steps)` | Undoes the newest ones, each with its record in one transaction |
| `fresh(list, production)` | Drops every table and view and migrates again. Refuses when `production` is true |
| `to_sql(list, dialect)` | The `sql.Migration`s, without running them |
| `database_command(words, list, production)` | `db:status`, `db:migrate`, `db:rollback [n]`, `db:fresh`, as lines to print |

They fail `sql.Error`, or `MigrationRefused { message }` when the list or the database does
not allow it.

**What can be rolled back.** `new_table` drops the table. `change_table` undoes its changes in
reverse, unless it drops a column: what was in it is gone. `raw` needs a `down`. Those of a
library, given to `with_library`, have none. `rollback` checks all the steps first, so a
refusal undoes nothing.

**Limits.** Run migrations from one process at a time, as `sql.migrate` asks: two apps that
start together on an empty database may make one of them fail to start. SQLite cannot change
the type of a column or add a constraint to one; write that with `raw` (make a new table, copy,
rename). `fresh` leaves what `raw` made that is not a table or a view, such as a PostgreSQL type.

### Does the model fit its table?

```blood
test "the table posts has what Post needs" {
    provide { std.sys.Random.Fixed, std.sys.Clock.Test, sql.sqlite.Memory } {
        let _ = artery.orm.migrate(migrations(.Sqlite))?
        assert artery.orm.check_model<Post>()? == ""
    }
}
```

It fails with what to do, such as `posts.slug: the model has it, the table does not. Write a
migration: artery make:migration add_slug_to_posts slug:str`. It compares names, kinds of
type and whether a column may be empty, not defaults, indexes or keys.

### An app made before 0.12

`create_table<T>` follows the struct, so adding a field to the model changes a migration that
ran and the app stops with `MigrationMismatch`. Before changing the model, write the table out:

1. Make `migrations` take a `dialect` and return `Vec<artery.orm.Migration>` with
   `with_library`, as above.
2. Replace `create_table<Note>(2, "create_notes", .Sqlite)` with `new_table(2, "notes")`,
   listing the columns **in the order of the struct** (`Option` is `optional: true`,
   `created_at` is `t.created_at()`). The SQL is the same text, so nothing runs again. If a
   column was spelled another way (`@sql.Table(unique: true)`, a default, your own type),
   `db:status` shows it as `CHANGED`: then keep it as a `sql.Migration` holding the old text,
   given to `with_library` when it is older than the written ones.
3. A library you add now, such as `artery.queue.sql.migrations(4, dialect)`, takes a number after
   your last migration. `with_library` puts the list in order.
4. To get `db:*`, copy `db_commands.blood`, `seeders.blood` and the two lines in `main` from
   `examples/starter`.

## Factories and seeders

```blood
let fake = artery.orm.Fake.new(1)
let users = artery.orm.create_rows(mut fake, 10) { _n, fake => User { email: fake.email() } }?
```

`seed_once("users") { t => ... }` runs a seeder a single time. Its block receives the
transaction: see the comment in `seeder.blood`. Its table comes from `seeders_migration`, or
from `prepare_seeders()`, which makes it when it is missing.

`create_table<T>`, `add_index` and the others that return a `sql.Migration` still work.
`create_table` suits a test or a throwaway database.

## Behaviour

- Database failures are `sql.Error`. A hook that refuses fails `Rejected`, and nothing is
  written.
- Events carry the table name and a count, never values or keys.
- Column names given as text are checked against the model.
- `update_all` and `delete_all` refuse a query with a limit, an offset or an order rather
  than ignore it.
- Outside `Atomic`, inside a plain `sql.tx`, events are published before the commit.

## Coming from Lucid

| Lucid | Here |
| --- | --- |
| `class User extends BaseModel` | A struct with `sql.Table` and `artery.orm.Model` |
| `await user.save()` | `artery.orm.save(user)?` returns the stored row |
| `user.$dirty` | `changed_columns(before, after)` |
| `User.query().preload('posts')` | `query<User>().preload(User.posts())` |
| `user.posts` | `User.posts().of(user)?` |
| `.withCount('posts')` | `.preload_count(User.posts())` |
| `user.related('posts').query()` | `User.posts().query_for(user)?` |
| `whereHas('posts')` | `.where(User.posts().where_has(query<Post>()))` |
| `db.transaction(...)` | `provide { artery.orm.Atomic() } { ... }` |
| `UserFactory.createMany(10)` | `create_rows(mut fake, 10) { ... }` |

## A whole example

[`examples/blog`](https://github.com/DavideCarvalho/artery/tree/main/examples/blog) is a blog
API with posts, comments and tags on this ORM, together with tokens, a cache, a rate limit
and traces.

## Deliberately left out

Extra columns on pivot tables, `where_has` through `has_one` and `has_many_through`, grouped counts,
`increment`, row locks, after-commit hooks and changing the type of a column. Blood's SQLite engine
refuses some valid subqueries that refer to the outer query. `where_has` avoids them; one
written by hand may not.

## Tests

```sh
blood test packages/artery-orm
```

They use a database, so they need the native engine. With
`PG_URL=postgres://user:password@host/scratch` the migrations also run on PostgreSQL, which
**drops every table** of that database.

On MySQL or MariaDB, the same tests and a few of their own:

```sh
ARTERY_ORM_DB='mysql://user:password@127.0.0.1:PORT/db?ssl-mode=disabled' python3 tools/orm-on-mysql.py
```

Each test makes a database `artery_orm_*` and drops it, so the account needs
``GRANT ALL ON `artery%`.*``.

## Module layout

Package `artery-orm` (implementation in `aggregates.blood`, `belongs_to.blood`, `bulk.blood`, `changes.blood`, `check.blood`, `derive.blood`, `excerpt.blood`, `factory.blood`, `fake.blood`, `full_text.blood`, `full_text_sql.blood`, `has_one.blood`, `many.blood`, `many_to_many.blood`, `migration.blood`, `migration_sql.blood`, `migrator.blood`, `model.blood`, `mysql.blood`, `paginate.blood`, `persist.blood`, `preload.blood`, `query.blood`, `records.blood`, `related.blood`, `relations.blood`, `schema.blood`, `search.blood`, `seeder.blood`, `through.blood`, `transaction.blood`, `trash.blood`, `upsert.blood`, `watched.blood`; tests in `aggregates_tests.blood`, `bulk_tests.blood`, `changes_tests.blood`, `core_tests.blood`, `factory_tests.blood`, `fake_tests.blood`, `full_text_tests.blood`, `integration_tests.blood`, `many_tests.blood`, `migration_postgres_tests.blood`, `migration_tests.blood`, `models_tests.blood`, `paginate_tests.blood`, `preload_tests.blood`, `relations_belongs_to_tests.blood`, `relations_has_one_tests.blood`, `relations_many_to_many_tests.blood`, `relations_related_tests.blood`, `relations_through_tests.blood`, `schema_tests.blood`, `search_tests.blood`, `seeder_tests.blood`, `transaction_tests.blood`, `trash_tests.blood`, `upsert_tests.blood`, `watched_tests.blood`).
