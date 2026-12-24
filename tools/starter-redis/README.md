
## Redis

This app tells its open pages things through Redis, so that several servers, and `starter work`
in a process of its own, reach every page.

```sh
docker compose up -d     # Redis on 127.0.0.1:6379
artery dev
```

| Variable | What |
| --- | --- |
| `REDIS_URL` | `redis://[user:password@]host:port[/db]`, or `rediss://` for TLS. The default is the Redis of `compose.yaml` |
| `REDIS_PREFIX` | Put before every key; `starter:` unless said. Two apps, or two copies of one (staging and production), on one Redis need different ones |

`blood test` needs no Redis: no test connects to one.

**What goes through Redis:** live messages only. A new app sends none: `artery make:notification`
and `artery make:graphql` add them, and then every server hears what any of them, or a job,
publishes. Sessions, the limits on sign in and jobs stay in the database, which the servers
already share. The dashboard at `/telescope` shows one server: the one that answered. The app has
no cache, limiter or lock of its own; to add one that the servers share, see
[artery.state.redis](https://github.com/DavideCarvalho/artery/tree/main/packages/artery-state-redis).

**When Redis is away**, at start or later, the app starts and pages and requests work, and the
terminal of a server with open pages says so. Live messages come back by themselves: when Redis
answers again, the server closes the streams of pages it may have failed to tell something, and
the browser opens them again. What was published meanwhile is not sent later: a GraphQL
subscription misses it, so read the list again there. A notification is not lost: the server
reads it from the database and tells it when Redis is back. A request that publishes while Redis
hangs waits up to a second for it. `/health` does not ask Redis: a load balancer would take every server
out at once for something none of them can fix, and pages that work would stop being served.
Watch Redis itself.

### From a job

A job reaches the pages too, also in `starter work`: what it publishes goes through Redis. A job
that calls `announce_post` of `artery make:graphql`, say, needs
`artery.broadcast.Broadcast` and `artery.diagnostics.Events` in the `needs` of its function, of
`run_job` (`jobs/run.blood`) and of `serve_jobs` (`workers.blood`). Tests that run jobs then
provide `artery.broadcast.Broadcast.Silent`.

### In production

Run one Redis that every server and worker reaches, on a private network, with a password, and
give each the same `REDIS_URL` and `REDIS_PREFIX`. Say `maxmemory-policy noeviction`: under
another, Redis may drop the events. With `appendonly yes` a restart of Redis keeps the last
events, so a page that reconnects is sent what it missed; without it, it is told that there is
a gap. More: [artery.broadcast.redis](https://github.com/DavideCarvalho/artery/tree/main/packages/artery-broadcast-redis).
