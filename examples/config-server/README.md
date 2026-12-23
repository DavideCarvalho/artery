# config-server

A small configuration service: Artery's router, config store and Telescope, served
over HTTP and kept in a SQLite file.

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

`DATABASE` (default `config.db`) and `PORT` (default `3333`) can be set too.
`./try.sh` builds it, calls every route, restarts it and checks what stayed.

It is an example. There is one token for everybody and no TLS.
