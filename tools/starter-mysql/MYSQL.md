# MySQL and MariaDB

This app keeps its data in MySQL 8.4 or MariaDB 11.4. Other versions were not tried.

```sh
docker compose up -d     # MySQL on 127.0.0.1:3306
blood run
blood test
```

Without Docker, make a database and an account on a server of yours, run `mysql-init.sql` as
its administrator, and set both variables:

| Variable | What |
| --- | --- |
| `DATABASE_URL` | What the app uses: `mysql://user:password@host:port/name` (or `mariadb://`). The default is the database of `compose.yaml` |
| `TEST_DATABASE_URL` | What the tests use, with the same default. Each test makes a database named `artery_scratch_...` and drops it: nothing in your databases is read or changed. A test that was killed leaves its database, and a run an hour later drops it |

## A server that is not on this machine

Without `ssl-mode` in the URL, the connection uses TLS when the server offers it and the
certificate must be good: one the server made for itself is refused. Do not copy the local
URL's `ssl-mode=disabled&allow-public-key-retrieval=true` to production: it lets somebody in
between read the password. **Blood's TLS is 1.3 only, and unaudited**: prefer a private
network.

## Connections

Each thread of the server can open up to four connections, 16 threads in all, and the workers
their own. Count them against `max_connections` (151 by default) for every copy of the app.
While the database is down, requests that need it fail and `/health` answers 503. At start,
the app waits 30 seconds for the database.

## Migrations

MySQL and MariaDB cannot undo a change to the schema. A migration that stops half way is
written down, and the app does not start: finish or undo it by hand, then run
`artery db:forget <number>`. `artery db:status` shows it.

## When two writes collide

The server can refuse one of two transactions that wait for each other (a deadlock). Outside
a transaction the driver sends the statement again. Inside one, your query answers
`sql.Error.Busy` and the transaction is over: the controller fails, the person gets an error,
and trying again is safe because nothing was written. To try again by itself, put the whole
transaction in a function and call it with `artery.orm.again_when_busy({ => try place(cart) })?`.
