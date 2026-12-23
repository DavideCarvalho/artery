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
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.11.0", path: "packages/artery-all" }
            caps: [.Clock, .Random]
        }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "sql.sqlite", source: .Blood, caps: [.Clock, .Fs, .Stdio] }
    ]
    grants: [
        Grant { via: ["sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["artery.all", "artery.authkit"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.chat"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.encryption"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.hash"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.web"], caps: [.Random] }
        Grant { via: ["artery.all", "artery.orm"], caps: [.Clock] }
    ]
}
```

Only the driver may touch the disk. Then run `blood pkg lock`.

It works on SQLite and PostgreSQL, and its tests ran on both. For PostgreSQL use Blood's
`sql.pg` instead of `sql.sqlite`:

```blood
Dep { name: "pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }
Dep { name: "sql.pg", source: .Blood, caps: [.Clock, .Fs, .Net, .Random] }
```

with `Grant { via: ["sql.pg", "tls"], caps: [.Fs] }` and
`Grant { via: ["sql.pg", "pg", "tls.io"], caps: [.Fs, .Net] }`. Then provide
`sql.pg.Open(config)`, and pass `.Postgres` to `create_table` and the other migrations.

`provide { sql.sqlite.Open("app.db", sql.sqlite.OpenOptions {}) }` around your program
opens a file. Tests use `sql.sqlite.Memory`.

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
| `after(key, limit)`, `for_each_chunk(size)` | Walk a large table by key, without counting |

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

## Migrations, factories and seeders

```blood
let _ = sql.migrate([
    artery.orm.create_table<User>(1, "users", .Sqlite),
    artery.orm.add_unique_index(2, "users_email", "users", ["email"])?,
    artery.orm.seeders_migration(3),
])?

let fake = artery.orm.Fake.new(1)
let users = artery.orm.create_rows(mut fake, 10) { _n, fake => User { email: fake.email() } }?
```

`create_table` follows the struct. Once it ran somewhere, freeze its text in a
`sql.Migration` before you change the model, or `sql.migrate` fails with
`MigrationMismatch`. Create PostgreSQL tables with it too: `create_table_sql` alone does
not number integer keys there.

`seed_once("users") { t => ... }` runs a seeder a single time. Its block receives the
transaction: see the comment in `seeder.blood`.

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
`increment`, row locks, after-commit hooks, down migrations and a table builder. Blood's SQLite engine
refuses some valid subqueries that refer to the outer query. `where_has` avoids them; one
written by hand may not.

## Tests

```sh
blood test packages/artery-orm
```

They use a database, so they need the native engine.

## Module layout

Package `artery-orm` (implementation in `aggregates.blood`, `belongs_to.blood`, `bulk.blood`, `changes.blood`, `derive.blood`, `factory.blood`, `fake.blood`, `has_one.blood`, `many.blood`, `many_to_many.blood`, `model.blood`, `paginate.blood`, `persist.blood`, `preload.blood`, `query.blood`, `records.blood`, `related.blood`, `relations.blood`, `schema.blood`, `seeder.blood`, `through.blood`, `transaction.blood`, `trash.blood`, `upsert.blood`, `watched.blood`; tests in `aggregates_tests.blood`, `bulk_tests.blood`, `changes_tests.blood`, `core_tests.blood`, `factory_tests.blood`, `fake_tests.blood`, `integration_tests.blood`, `many_tests.blood`, `models_tests.blood`, `paginate_tests.blood`, `preload_tests.blood`, `relations_belongs_to_tests.blood`, `relations_has_one_tests.blood`, `relations_many_to_many_tests.blood`, `relations_related_tests.blood`, `relations_through_tests.blood`, `schema_tests.blood`, `seeder_tests.blood`, `transaction_tests.blood`, `trash_tests.blood`, `upsert_tests.blood`, `watched_tests.blood`).
