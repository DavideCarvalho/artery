# live

A chat room in one page: `artery.server.serve_live_many` with a WebSocket and an
`EventSource` listening to the same topic. Requests are answered by eight threads; the
socket path `/ws` by the thread that keeps the connections.

```sh
export LIVE_TOKEN=$(openssl rand -hex 24)
blood build artery.examples.live.main -o live && ./live
```

Run it from the workspace root (or set `LIVE_PAGE` to `live.html`), and open
`http://127.0.0.1:3333` in two tabs. `PORT` changes the port.

```sh
auth="Authorization: Bearer $LIVE_TOKEN"
curl -N 'localhost:3333/events?topic=chat/lobby'
curl -H "$auth" -d 'hello' 'localhost:3333/publish?topic=chat/lobby&event=said'
curl -H "$auth" 'localhost:3333/listeners?topic=chat/lobby'
```

`./examples/live/try.sh` builds it and checks it with `curl` and Node's own
`WebSocket` and `fetch` (Node 22 or newer), in under a minute.

## Several processes

With `REDIS_URL` set, events go through Redis
([`artery.broadcast.redis`](../../packages/artery-broadcast-redis)) and each process hears all
of them. `proof.py` starts its own Redis and checks that, with `kill -9` and a Redis that hangs:

```sh
python3 examples/live/proof.py ./live 56391 /tmp/empty_folder
```

It is an example. Visitors are whoever `?name=` says they are, so `users/:name`
topics are not private here, and there is no TLS.
