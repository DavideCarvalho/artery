# State among processes

With `REDIS_URL` set, the four stores are in Redis
([`artery.state.redis`](../../packages/artery-state-redis)) and the database keeps the app's
tables. The controller is the same. `redis_proof.py BINARY PORT FOLDER` kills and hangs a Redis
of its own.

`controller.blood` uses a cache, a request limit, a lock and sessions from
[`artery.state`](../../packages/artery-state), and runs as several processes on one database.

```sh
blood build artery.examples.state.main -o state
DATABASE=state.db ./state migrate          # or DATABASE_URL=postgres://..
DATABASE=state.db PORT=3333 ./state &
DATABASE=state.db PORT=3334 ./state &
curl -X POST localhost:3333/login -H 'content-type: application/json' -d '{"user":"ana"}' -i
```

The cookie is `Secure`: a browser sends it over HTTPS, or to `localhost`.

`proof.py` starts four of them on a new database, checks what they share, and kills them with
`-9` while they work. It takes about two minutes.

```sh
python3 examples/state/proof.py ./state sqlite:/tmp/new.db
python3 examples/state/proof.py ./state 'postgres://user:password@127.0.0.1:5432/empty_database?sslmode=disable'
```
