Moves the app to another database, or another Redis, while it runs. The new one is tried before; when
something is wrong with it, the app stays where it was. No request fails because of the move.

```blood
Dep { name: "artery.swap" }
```

It holds an address and says when it changed. What is opened there is yours: SQLite, PostgreSQL,
MySQL, Redis, and also one kind in place of another.

## Each thread

A thread of `artery.server.serve_many` attends on what there is, leaves between two requests when it
moved, closes what it had, and comes back on the new one:

```blood
while !seat.closing() {
    let now = database.now()
    let attended: Option<()> = try {
        provide { crypto.Unaudited, tls.Unaudited, sql.pg.Open(settings(now.address)?) } {
            provide { App } { seat.attend_while({ => database.stays(now) }) }
        }
    }
    if attended.is_none() { std.sys.Clock.sleep(std.time.millis(200)) }
}
```

`attend_live_while` is the one for `serve_live_many`: streams and sockets stay open.

## The move

```blood
match database.change(address, { there => wrong_with(there) }) {
    .Yes => seat.call_all()          // those that wait for a request look around too
    .No { why } => std.sys.Stdio.eprintln("the database stays where it was: $why")
    .Same => ()
}
```

`wrong_with` opens the new one and answers `""` or what is wrong, without the address, which can have
a password. Look there for what the app needs, not only for an answer: run the migrations, or ask
`artery.orm.status` that none is missing.

With a central app this goes in what `artery.config.fleet.follow` calls after a change, and nobody
starts anything again. [examples/hub](../../examples/hub) does it with SQLite and PostgreSQL.

## Limits

- **It does not copy data.** The new database has what you put there before.
- For a moment both are in use: a request that began before the move ends on the old one, and another
  thread may already be on the new one. When a write in that moment may not be missing from the new
  one, stop the writes first, or replicate from the old one.
- What keeps something of the database in memory, such as a cache, does not know that it moved.
- A thread that is not of the server, such as a worker of a queue, has to do the same: give it
  `{ => seat.closing() || !database.stays(now) }` as what stops it, inside such a loop.
- The threads of one process move together. Each process moves when it hears of it.

## Tests

`blood test packages/artery-swap`, and `packages/artery-server` for the threads that leave and come
back.

## Module layout

Package `artery-swap` (implementation in `swap.blood`; tests in `swap_tests.blood`).
