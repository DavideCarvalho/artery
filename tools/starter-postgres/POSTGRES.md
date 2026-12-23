# PostgreSQL

This app keeps its data in PostgreSQL.

```sh
docker compose up -d     # PostgreSQL on 127.0.0.1:5432
blood run
blood test
```

Without Docker, point both at a server of yours:

| Variable | What |
| --- | --- |
| `DATABASE_URL` | What the app uses. The default is the database of `compose.yaml` |
| `TEST_DATABASE_URL` | What the tests use, with the same default. Each test works in temporary tables: nothing in that database is read, changed or left behind |

Each thread of the server keeps one connection, 16 in all, and can open up to four. Count them
against `max_connections` for every copy of the app. A connection is checked before it is used,
so a database that is restarted costs no request; while it is down, requests that need it fail
and `/health` answers 503. At start, the app waits 30 seconds for the database.

For a database across a network, say `?sslmode=verify-full` in the URL. **Blood's TLS is 1.3
only, and unaudited**: prefer a private network.
