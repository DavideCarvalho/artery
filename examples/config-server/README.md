# config-server

A small configuration service: Artery's router, config store and Telescope, served
over HTTP and kept in a SQLite file, or in MySQL or MariaDB.

```sh
export ARTERY_TOKEN=$(openssl rand -hex 24) ARTERY_KEY=$(openssl rand -hex 24)
blood build artery.examples.config_server.main -o config-server && ./config-server
```

```sh
auth="Authorization: Bearer $ARTERY_TOKEN"
curl -H "$auth" -X PUT -d '"Shop"' localhost:3333/config/shop/production/site.name
curl -H "$auth" -X PUT -d 'hunter2' 'localhost:3333/config/shop/production/db.password?secret=true'
curl -H "$auth" localhost:3333/config/shop/production
```

Secrets are stored encrypted and left out of the answer. Each answer has an
`x-trace-id`, and `/traces/<id>` lists what the modules did for it.

## MCP

`POST /mcp` serves the read-only `config_*` tools from the database, to MCP clients of
revision 2026-07-28 and of the handshake revisions. Give the client the URL
`http://127.0.0.1:3333/mcp` and the header `Authorization: Bearer <ARTERY_TOKEN>`. Secret
values are masked. A web page is refused unless its origin is in `ARTERY_ORIGINS`
(comma separated, empty by default). No CORS headers are sent.

```sh
curl -H "$auth" -H 'Content-Type: application/json' localhost:3333/mcp \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"config_list_scopes"}}'
```

The stored configuration can be read in three more ways, all from one list in `main.blood`
(`exposed`), with the same token and the same masking:

| | |
| --- | --- |
| `GET /api/config/list_entries?app=shop` | REST. `/api/openapi.json` describes it |
| `POST /graphql` | `{ config { listEntries(app: "shop") { items { key value } } } }`. Open it in a browser for a playground |
| `POST /mcp` | For agents |

`DATABASE` (default `config.db`) and `PORT` (default `3333`) can be set too. `DATABASE` may be
a `mysql://` or `mariadb://` address (see [artery.mysql](../../packages/artery-mysql)).
`./try.sh` builds it, calls every route, restarts it and checks what stayed.

It is an example. There is one token for everybody and no TLS.
