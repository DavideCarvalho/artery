## Before the first real user

E-mails are **printed in the log**, with their sign-up and password links, which are secrets.
Put `artery.mail.smtp.Smtp` in place of `artery.mail.terminal.Terminal` in `server.blood`
(see [artery.mail.smtp](../artery-mail-smtp/README.md)).

## An app with pages

`artery build` writes the program and `public/build`. The server needs both and `public/`, and
no Node. Leave `VITE_URL` and `ARTERY_DEV` unset: they are `artery dev`'s. The `Dockerfile`
builds the pages in a Node stage of its own. Replace `public/build` together with the program:
the manifest is read at start.

## Settings

The app reads environment variables. `.env` is only for `artery dev`: on a server, set them in
systemd or Docker, as below.

| Variable | On a server |
| --- | --- |
| `ORIGIN` | The address people use, such as `https://shop.example`. Links in e-mails start with it, other origins may not change anything, and the session cookie is `Secure` |
| `PROXIES` | `1` behind Caddy. Login then limits attempts by the address Caddy wrote in `X-Forwarded-For`, and the dashboard stops trusting "this machine" |
| `PUBLIC` | `yes` to answer other machines. Leave it unset when Caddy runs on the same machine. The Docker image sets it |
| `PORT` | 3333 unless set |
| `DATABASE` | The SQLite file |
| `DATABASE_URL` | For an app made with `--postgres` |
| `REDIS_URL`, `REDIS_PREFIX` | For an app made with `--redis`: see below |
| `TELESCOPE_PASSWORD` | 12 bytes or more, to reach `/telescope`. Without it the dashboard is closed |
| `SSR_URL` | For an app made with `--inertia`: the process that draws the first visit of a page, such as `http://127.0.0.1:13714`. Without it the browser draws. See [artery.inertia.ssr](../artery-inertia-ssr/README.md) |

Set `PROXIES` to the number of proxies that are really there. Too many, and a visitor can write
the address the app believes.

## With systemd

The machine that builds needs Git, Blood 0.0.30, Clang 16 or newer (18 on arm64) and `lld`. The server needs
Linux on x86-64 (Haswell or newer) or arm64, with a glibc no older than the builder's, and the
system's certificates (`ca-certificates`) if the app connects anywhere with TLS.

```sh
blood pkg fetch
blood build shop.main --release -o server
```

On the server, once:

```sh
sudo useradd --system --no-create-home shop
sudo mkdir -p /opt/shop /etc/shop
```

Put `server` and the folder `public/` in `/opt/shop`. In `/etc/shop/env`, readable by root only
(`chmod 600`):

```sh
ORIGIN=https://shop.example
PROXIES=1
DATABASE=/var/lib/shop/app.db
TELESCOPE_PASSWORD=something-long-and-your-own
```

`/etc/systemd/system/shop@.service`. The part after `@` is the port, so that two copies can run
while you update:

```ini
[Unit]
Description=shop on port %i
After=network-online.target
Wants=network-online.target

[Service]
User=shop
WorkingDirectory=/opt/shop
EnvironmentFile=/etc/shop/env
Environment=PORT=%i
ExecStart=/opt/shop/server
Restart=on-failure
RestartSec=2
TimeoutStopSec=20
StateDirectory=shop
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now shop@3333
curl http://127.0.0.1:3333/health      # ok
journalctl -u shop@3333 -f
```

## With Docker

The app has a `Dockerfile`: one stage builds with Blood, the other holds the program and
`public/`, and runs as a user that is not root. The build downloads Blood and its packages.

```sh
docker build -t shop .
docker run -d --name shop --restart unless-stopped \
    -p 127.0.0.1:3333:3333 -v shop-data:/data \
    -e ORIGIN=https://shop.example -e PROXIES=1 -e TELESCOPE_PASSWORD=... shop
```

Publish on `127.0.0.1` as above, or the port is open to everybody, past Caddy. `docker stop`
sends `SIGTERM`, and the app finishes the requests it has and exits. With `--postgres`, give
`DATABASE_URL` and drop the volume: `compose.yaml` is for development only.

## HTTPS with Caddy

`/etc/caddy/Caddyfile`. Caddy gets the certificate, passes `Host` on, and writes the visitor's
address in `X-Forwarded-For`:

```
shop.example {
    reverse_proxy 127.0.0.1:3333 {
        lb_try_duration 10s
    }
}
```

`lb_try_duration` makes Caddy wait and try again while nothing listens on the port, instead of
answering 502 at once. To have browsers refuse plain HTTP from then on, which cannot be taken
back, add `.hsts(31536000)` to `policy()` in `settings.blood`.

## Downloads: the proxy sends the files

For an app that keeps files with [artery.media.folder](../artery-media-folder/README.md). Without
this the app reads each download whole into memory. With it, the app only says who may have a
file, and Caddy or nginx reads it from the folder and sends it, with ranges and resume.

**Do the three steps in this order.** An app with the setting on and a proxy not set up for it
answers empty files, which a browser may keep for a year.

### 1. Let the proxy read the folder

Give the folder a fixed place, here `/var/lib/shop/storage` (`Config.root`), and a group that the
proxy is in. Private files stay closed to everybody else.

```sh
sudo groupadd shopfiles
sudo usermod -aG shopfiles caddy       # `www-data` or `nginx` for nginx
sudo install -d -o shop -g shopfiles -m 2750 /var/lib/shop/storage
sudo systemctl restart caddy
```

The `2` in `2750` makes every file and folder the app creates belong to `shopfiles`. The app must
not run with a `UMask` that takes the group's rights away (systemd's `0022` is fine).

A folder that already has files, once:

```sh
sudo chgrp -R shopfiles /var/lib/shop/storage
sudo chmod -R g+rX /var/lib/shop/storage
sudo find /var/lib/shop/storage -type d -exec chmod g+s {} +
```

With Docker and the proxy on the host, use the same folder and group, owned by the user of the
image, and mount it at the same path: `install -d -o 10001 -g shopfiles -m 2750 ...` and
`-v /var/lib/shop/storage:/var/lib/shop/storage`. A proxy in a container mounts it read only at
that path, and its workers need the folder's group id (the official Caddy image runs as root and
needs nothing; nginx's does not).

### 2. The proxy

Caddy, in place of the block under "HTTPS with Caddy":

```
shop.example {
    reverse_proxy 127.0.0.1:3333 {
        lb_try_duration 10s

        @file header X-Accel-Redirect /_files/*
        handle_response @file {
            root * /var/lib/shop/storage
            rewrite * {rp.header.X-Accel-Redirect}
            uri strip_prefix /_files
            # The app's headers, but for those that describe its empty body.
            copy_response_headers {
                exclude X-Accel-Redirect Content-Length Content-Range Accept-Ranges Etag Last-Modified Date
            }
            file_server {
                hide .uploads
            }
        }
    }
}
```

nginx instead:

```
server {
    # your `listen`, `server_name` and certificate lines
    sendfile on;
    tcp_nopush on;

    location / {
        proxy_pass http://127.0.0.1:3333;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        client_max_body_size 32m;
    }
    location ^~ /_files/ {
        internal;
        alias /var/lib/shop/storage/;
        # nginx keeps Content-Type, Content-Disposition, Cache-Control and Set-Cookie of the
        # app's answer, and no other. A line whose header the app did not send adds nothing.
        add_header X-Content-Type-Options $upstream_http_x_content_type_options always;
        add_header Content-Security-Policy $upstream_http_content_security_policy always;
        add_header Strict-Transport-Security $upstream_http_strict_transport_security always;
        add_header Referrer-Policy $upstream_http_referrer_policy always;
        add_header X-Frame-Options $upstream_http_x_frame_options always;
        add_header Cross-Origin-Opener-Policy $upstream_http_cross_origin_opener_policy always;
        add_header Access-Control-Allow-Origin $upstream_http_access_control_allow_origin always;
        add_header Access-Control-Allow-Credentials $upstream_http_access_control_allow_credentials always;
        add_header Access-Control-Expose-Headers $upstream_http_access_control_expose_headers always;
        add_header Vary $upstream_http_vary always;
    }
    # Uploads that are not finished.
    location ^~ /_files/. { internal; return 404; }
}
```

nginx passes on few of the app's headers with a file, hence the `add_header` lines: add one for
any other header your app puts on downloads. `internal` keeps `/_files/` closed to visitors;
keep the `^~`, or a rule for `*.png` of yours could answer in its place. With Caddy there is no
address for the folder at all.

### 3. The app

```blood
artery.media.folder.Config { root: "/var/lib/shop/storage", secret: secret,
    sent_by: .Proxy { prefix: "/_files", group_reads: true } }
```

`group_reads` writes private files `0640` in place of `0600`. Then ask for a public file:
`curl -sI https://shop.example/files/public/...` must say its real `Content-Length`, not 0.

## With Redis

An app made with `--redis` needs one Redis that every server and worker reaches. Keep it on a
private network, with a password, and give all of them the same `REDIS_URL`
(`redis://:password@10.0.0.5:6379`) and `REDIS_PREFIX`. Staging and production on one Redis need
different prefixes. In `redis.conf`:

```
maxmemory-policy noeviction
appendonly yes              # a restart keeps the last events
```

Start servers and Redis in any order. While Redis is away the app serves pages and requests, and
live messages wait; what was published meanwhile is not sent later. Monitor Redis itself:
`/health` does not ask it. More: [artery.broadcast.redis](../artery-broadcast-redis/README.md).

## Health

`GET /health` answers `200 ok` when the database answers and `503 unavailable` when it does not,
and says nothing else. It needs no session and is not recorded in the dashboard. Point your
monitoring at `https://shop.example/health`.

## Traces, metrics and logs

`OTEL_EXPORTER_OTLP_ENDPOINT` sends them to an OpenTelemetry collector, and
`OTEL_EXPORTER_OTLP_HEADERS="authorization=Bearer .."` the key it asks for. Grafana Cloud, Datadog and
Honeycomb give you both. With several servers give each app one `OTEL_SERVICE_NAME`, the same on all
of its servers. A collector that is down slows nothing: what cannot be sent for a minute is dropped
and counted.

## Backups

### SQLite

The database is three files (`app.db`, `app.db-wal`, `app.db-shm`), and recent writes are in the
second. **Copying `app.db` alone loses them.** SQLite's own tool takes a whole copy while the
app runs (`apt install sqlite3`). Run it as the user that owns the files:

```sh
sudo -u shop sqlite3 /var/lib/shop/app.db ".timeout 5000" ".backup '/var/lib/shop/backup.db'"
sqlite3 /var/lib/shop/backup.db "PRAGMA integrity_check"
```

Then copy `backup.db` to another machine. With Docker, the files are in the folder that
`docker volume inspect shop-data` names.

To restore, stop the app, remove all three files, copy the backup to `app.db`, give it to the
app's user and start the app.

### PostgreSQL

```sh
pg_dump --format=custom --file=shop.dump "$DATABASE_URL"
pg_restore --no-owner --dbname="$EMPTY_DATABASE_URL" shop.dump
```

## Updating

The app creates missing tables when it starts. Back up first.

### The short way

Replace `server` (with `mv`, since a running program cannot be written over) and restart:

```sh
sudo mv server.new /opt/shop/server && sudo systemctl restart shop@3333
```

The app finishes the requests it has, for up to 5 seconds. Caddy holds new ones while nothing
listens. But **a request that arrives while the old copy is still finishing is not answered**:
it can end as a 502. On a quiet app that window is a few milliseconds.

### Without losing requests

Start the new version on another port, move Caddy to it, then stop the old one:

```sh
sudo mv server.new /opt/shop/server
sudo systemctl start shop@3334
curl --retry 20 --retry-connrefused --retry-delay 1 -f http://127.0.0.1:3334/health
sudo sed -i 's/127.0.0.1:3333/127.0.0.1:3334/' /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo systemctl disable --now shop@3333
sudo systemctl enable shop@3334
```

Next time, the other way round. For a moment both copies run on one database, so a change to the
tables must be one the old copy can live with: add a column in one release, remove the old one in
a later release. What a copy holds in memory, such as the dashboard's records, starts empty. Accounts,
sessions and the counts of wrong passwords are in the database.

With Docker the same works with two containers on two ports and one volume.

Answers that stay open, such as event streams and WebSockets, are cut when a copy stops: their
clients must connect again.

## Module layout

Package `artery-cli` (implementation in `app.blood`, `build.blood`, `client.blood`, `crud_pages.blood`, `database.blood`, `dev.blood`, `documents.blood`, `documents_template.blood`, `dotenv.blood`, `email.blood`, `generate.blood`, `graphql.blood`, `graphql_template.blood`, `inertia_template.blood`, `job.blood`, `main.blood`, `make.blood`, `make_command.blood`, `make_page.blood`, `migration.blood`, `model.blood`, `names.blood`, `new.blood`, `notification.blood`, `notify.blood`, `notify_template.blood`, `older.blood`, `pages_dev.blood`, `postgres.blood`, `redis_app.blood`, `redis_template.blood`, `refusal.blood`, `served.blood`, `teams.blood`, `teams_template.blood`, `template.blood`, `types.blood`, `watch.blood`; tests in `cli_tests.blood`, `dev_tests.blood`, `pages_tests.blood`).
