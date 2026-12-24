Notifications in a database (SQLite, PostgreSQL, MySQL or MariaDB): in the app, by e-mail, and shown on open
pages without a reload.

```blood
// In the controller, inside the transaction that saves the comment.
let _ = artery.notify.sql.notify(post.owner_id, CommentAdded { post_id: post.id, comment_id: id, author })?
```

`notify` answers `sql.Error` on failure; in a controller turn that into your `artery.Failure`.

## In an app

```sh
artery make:notification CommentAdded post_id:i64 comment_id:i64 author:str
```

The first time this wires everything: packages, a migration, the routes, the e-mail job, the
server that keeps open pages (`listen.blood`) and, in an app with pages, the bell. It needs
sign in, e-mail and jobs, which `artery new` gives. In an app made with `--from`, give
`--from <checkout>` again, to copy the new packages. In an app made before 0.14, or whose
`listen.blood` or layout was changed, it says what it left for you to write.

By hand, the parts are:

| Where | What |
|---|---|
| migrations | `for more in artery.notify.sql.migrations(N, dialect) { library.push(more.clone()) }`, `N` the next free number |
| routes | `artery.notify.sql.Inbox.endpoints()`, the layer `artery.notify.sql.Inbox.Live(kinds)`, `?? artery.notify.sql.Inbox.handle(ctx)` |
| `run_job` | `claim.on({ job => try artery.notify.sql.send(job) })` |
| server | `artery.server.serve_live_many` with `Realtime.new(artery.notify.sql.rules())` and `Broadcast.Memory` |
| one thread of it | `artery.notify.sql.watch(Watch { origin }, { => seat.closing() })`, with its own database connection and `Publishing.At(seat)` |

## Each reader's language

A notification written with `artery.i18n.later` (see
[`artery.notify`](../artery-notify/README.md)) is sent with `send_in`, which asks for the
reader's language and then for each text in it. `send` refuses one, and the job fails saying so,
so that keys are never e-mailed.

```blood
claim.on({ job => try artery.notify.sql.send_in(job,
    { user => language_of_user(user.to_i64()) ?? words.default },
    { locale, text => words.said(locale, text) }) })
```

The footer and the "Open" button are translated by the same call. The list and the choices are
put in words by `artery.i18n.answered`.

## Routes

All for the signed in person, and nobody else's: an id of another is answered 404. The ones
that change something want `content-type: application/json` from your own origin.

| Route | |
|---|---|
| `GET /notifications?page=2` | `{items, unread, page, more}`, unread first, 20 a page |
| `GET /notifications/count` | `{unread}` |
| `POST /notifications/:id/read` | mark one |
| `POST /notifications/read` | mark all; `{"seen": ms}` leaves what changed after that |
| `GET`, `PUT /notifications/preferences` | what comes by e-mail; `PUT {"name", "email"}` |
| `GET /notifications/stream` | server-sent events: an empty one when something changed |

## How it behaves

- **Language.** The bell has its words in `messages/`, under `pages.bell`. What a notification says is
  written when it happens, in the language your `app` and `email` use, not in each reader's. The
  small print of the e-mail is English until `email` gives a `note`.
- **Transaction.** The notification and the e-mail job are written on your `sql.Db`. No commit,
  no notification. The job is run by your workers.
- **Once.** The same `event` for the same person is written once, also across processes and
  retries. The e-mail is sent **at least once**: a worker killed after the mail server accepted
  it and before that was written sends it again.
- **Bursts.** While unread and younger than `group_ms`, the same `group` updates one
  notification. It gets one e-mail, `email_delay_ms` after the first, with the count of that
  moment; what arrives after it is sent adds no e-mail.
- **Not e-mailed**: read in the app before the delay ended (unless `required`), turned off,
  or an address that is not confirmed.
- **One person at a time.** Writes about one person are taken in turn. Telling several in one
  transaction, use `notify_all`: it goes in the order of ids. Two transactions that call
  `notify` for the same people in opposite orders can deadlock on PostgreSQL, and one fails.
  On MySQL and MariaDB a `notify` in no transaction of yours is run again; inside one, it
  fails `Busy` with the rest of the transaction.
- **On MySQL and MariaDB** a kind's name and a group have at most 191 characters, and an
  event's key 500. A longer one fails the write. Create the tables with `artery.orm.migrate`.
- **Delay on screen.** Each server looks every `poll_ms` (1 s) for the people connected to it:
  one indexed query for each 500 of them, none when nobody is connected. So a change shows
  within about a second, whichever process or machine made it. The page asks again on every
  connect, so nothing is lost while it was away.
- **With `artery.broadcast.redis`** each server still watches the database, so a person with
  pages open on two servers is told twice of one change, and the pages read the list again.
  While Redis cannot be reached the change is kept and told at the next look.
- **Kept** for `keep_ms` (90 days; `keep_notifications_ms` in `notifications/setup.blood`),
  read or not. After that the same event could notify again.
- **Links in e-mails** start with the origin that `watch` (or `use_origin`) writes in the
  database when the server starts. Until then a job with a link fails and is tried again.
- A job that calls `notify` needs `artery.diagnostics.Events` in `run_job`'s `needs` too.
- Deleting an account does not delete its notifications. Call `artery.notify.sql.erase(user)`,
  or they go with age. No e-mail is sent to an account that is gone.

## API

`notify(user, what) -> Option<u64>`, `notify_all(users, what) -> u64`, `list`, `unread`,
`mark_read`, `mark_all_read`, `choices`, `choose`, `forget(keep_ms)`, `erase(user)`, `send`, `send_in`,
`Send`, `watch`, `Watch`, `tell_changes`, `use_origin`, `topic`, `rules`, `migrations`,
`Inbox`, `Inbox.Live`.

It needs `std.sys.Clock`, and reads the address of a person from `artery_users`, the table of
`artery.login.sql`.

## Tests

`blood test packages/artery-notify-sql`; with `PG_URL` set, also on that PostgreSQL database,
whose tables of the same names it drops.

With `ARTERY_MYSQL_URL_NOTIFY` or `ARTERY_MARIADB_URL_NOTIFY`, each a database of the test's
own, the same checks run on MySQL or MariaDB, and eight threads tell two people at once.

## Module layout

Package `artery-notify-sql` (implementation in `controller.blood`, `inbox.blood`, `live.blood`, `notify.blood`, `schema.blood`, `send.blood`; tests in `notify_tests.blood`, `support_tests.blood`).
