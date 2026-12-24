# orders

An order that survives its process. A durable workflow charges it, waits for an approval,
packs it and ships it; permissions say who may approve, and a feature flag picks the carrier.
Everything is in one SQLite file, or in a MySQL or MariaDB database: say which with `DATABASE`,
a path or a `mysql://` or `mariadb://` URL (empty, and made by `./orders setup`). One binary is the
API, the worker, or both.

```sh
blood build artery.examples.orders.main -o orders
./orders setup                                  # the tables, once
ROLE=api ./orders &                             # port 3333
ROLE=worker WORKER_NAME=w1 ./orders &
ROLE=worker WORKER_NAME=w2 PACK_MS=2000 ./orders &
curl -H 'content-type: application/json' -d '{"order":7}' localhost:3333/orders
curl -i -H 'content-type: application/json' -d '{"by":"ana"}' localhost:3333/orders/7/approve   # bruno may not
curl localhost:3333/orders/7
./orders express on                             # the carrier of orders not yet shipped
```

Without `ROLE` the one process does both, and makes the tables itself.

| File | |
| --- | --- |
| `workflow.blood` | `fulfil`, an ordinary function whose steps use the database, and the worker |
| `api.blood` | The controller: place, approve, show. It executes nothing |
| `main.blood` | The roles |

The API answers four requests at once (`artery.server.serve_many_until`), each thread with a
connection to the database of its own.

Stop a worker with Ctrl+C or SIGTERM: it finishes its step and gives the order back. Kill it with
`kill -9`: the steps that finished do not run again, and another worker takes over when the lease
ends. The step that was running runs again, which is why `charge` uses `ctx.step_key()`.

`examples/orders/try.sh` starts one API and two workers, kills one in the middle of packing and
stops another. There is no authentication (the caller says who approves) and no real payment
provider: `charge` writes a row. `ORDERS_DATABASE=<url> examples/orders/try.sh` runs it on a server.
