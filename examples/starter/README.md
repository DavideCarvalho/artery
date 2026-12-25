# starter

What `artery new` gives you: a controller with a model, accounts, API docs, a dashboard and
static files, already wired.

```sh
artery dev               # http://localhost:3333, again after each change
blood test
```

`artery dev` and `artery db:*` read `.env` (copy `.env.example`). A server does not: give it its variables there.

| Where | What |
| --- | --- |
| `controllers/` | Routes and what they do |
| `models/` | Your tables, as structs |
| `migrations.blood` | The tables, in order |
| `database.blood` | Which database, and how it is opened |
| `jobs/` | Work done after the answer has gone |
| `support_tests.blood` | What the route tests ask: see Tests |
| `seeders.blood`, `seeders/` | Rows to start with |
| `db_commands.blood` | The `db:*` commands |
| `routes.blood` | The list of controllers |
| `settings.blood` | Port, database, address, proxies, who sees the dashboard |
| `server.blood` | What the app uses, put together |
| `public/` | Files served, in the reader's language where marked: see Languages |
| `messages/` | What the app says, in each language |
| `language.blood` | Which language a request is in |
| `.env.example` | The variables `settings.blood` reads; copy to `.env` for `artery dev` |
| `Dockerfile` | The image of the app, for a server |

`GET /health` answers 200 when the database does and 503 when not. To put the app on a server,
see [DEPLOY.md](https://github.com/DavideCarvalho/artery/blob/main/packages/artery-cli/DEPLOY.md).

`artery make:crud Post title:str body:str` adds a model, its table, a controller and a test.

To change a table, add a migration, never edit one that ran:

```sh
artery make:migration add_slug_to_notes slug:str    # and add `slug: str = ""` to Note
artery db:migrate                                   # also: db:status, db:rollback, db:seed, db:fresh
```

The app migrates when it starts. `MIGRATE=no` leaves that to `db:migrate`.

To ask for a signed in person in a controller, add `ctx: artery.http.HttpContext` to the
operation, `artery.login.Login` to the controller's `needs`, and:

```blood
let user = artery.login.require(ctx)?
```

## API tokens

A phone app or a script sends a token in place of the session cookie. `require` takes sessions
only. A route lets tokens in by naming what they must be able to do, as `controllers/notes.blood`
does (the controller then `needs` `artery.login.Tokens` too):

```blood
let user = artery.login.require_ability(ctx, "notes:write")?
```

The abilities of this app are listed in `token_settings` in `settings.blood`. A person makes and
revokes their tokens on `/account`, or with the routes
`/auth/tokens`. With a session from the sign in, `curl` does:

```sh
# Sign in (the account must be confirmed: the link is in the terminal), keeping the cookie.
curl -c jar -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"your password"}' http://localhost:3333/auth/login
# Make a token: the answer holds it, once.
curl -b jar -H 'content-type: application/json' \
  -d '{"name":"script","abilities":["notes:read","notes:write"],"expires_in_days":90,"password":"your password"}' \
  http://localhost:3333/auth/tokens
# Use it. No cookie, no other header.
curl -H 'authorization: Bearer art_...' http://localhost:3333/notes
curl -H 'authorization: Bearer art_...' -H 'content-type: application/json' \
  -d '{"title":"Milk"}' http://localhost:3333/notes
```

The account gets an e-mail about each new token (`Tokens.Announced` in `server.blood`).
A new password, a reset or a new e-mail address ends the account's tokens. More in
[artery.login](https://github.com/DavideCarvalho/artery/tree/main/packages/artery-login).

## Languages

The app speaks English and Brazilian Portuguese: the words are in `messages/`, one file for each
language. `artery.i18n.t("notes.saved", [])` says one in the language of the request, which is the
person's choice (kept in a cookie, and in the account), else the browser's, else `APP_LOCALE`.
`blood test` fails when a language lacks a key. To add a language, add its file,
such as `messages/es.json`: the menu offers it. What artery itself says stays in English until
the file has those keys, which `blood test --show-output -k "has no words for is listed"` lists. In `public/` and `account-pages/`, the text after a
tag with `data-t="key"` is replaced as the page is sent. See
[artery.i18n](https://github.com/DavideCarvalho/artery/tree/main/packages/artery-i18n).

## Account page, passkeys and other ways to sign in

`/account` has passkeys, sessions, API tokens, a new e-mail address and deleting the account. A
passkey signs in with a fingerprint, a face or a device PIN, without an e-mail or a password, and
asks for no second factor code. Set `ORIGIN` to where people reach the app: a passkey belongs to
its host, so use `localhost` in development, not `127.0.0.1`.

Set `AUTH_KEY` (`head -c 32 /dev/urandom | base64`) for a second factor. Set
`GOOGLE_CLIENT_ID`/`_SECRET`, `GITHUB_CLIENT_ID`/`_SECRET` or `OIDC_ISSUER`/`OIDC_CLIENT_ID`/`_SECRET`
for a button on the sign in page: see `.env.example`. The code is in `account.blood`, the pages in
`account-pages/`. Keep `AUTH_KEY`: whoever turned a second factor on needs it to sign in.
The second factor is set up with a QR code, and whoever signs in with a code may tick
"remember this device" (30 days): `DeviceConfig` in `account.blood`.

E-mails are printed in the terminal, and shown as they look at `/telescope/mail` (in
development only; the copies are in `.mail/`). `artery make:email Welcome name:str` writes one
in `emails/`. To send them, put `artery.mail.smtp.Smtp` in place of
`artery.mail.terminal.Terminal` in `workers.blood`, add the package to `package.blood` as its
README says, and add what it `needs` to the functions of `workers.blood`.

## Tests

A test asks the app's own routes, on a database of its own:

```blood
let client = artery.testing.Client.new()
client.as_user("ana@example.com")?   // the notes are for who is signed in
let _ = client.post("/notes", NewNote { title: "Hi" })?.status(201)?.has("title", "Hi")?
```

The checks and the client are in the README of `artery.testing`.

## Other services

`artery make:client GitHub https://api.github.com` declares another service's API in
`clients/git_hub.blood`, as a controller is declared, and lists it in `apis.blood`. A controller
that `needs { GitHub }` calls it:

```blood
try { GitHub.item(params)? } catch { error => fail error.as_failure() }
```

A slow service is given up after 10 seconds, a call that is safe to repeat is tried again, and one
that keeps failing is left alone for a while. A test says what it answers, with
`artery.client.fake(..)`, and uses no network. A job provides `GitHub.Remote` around what calls.

## Traces in Grafana and the like

Set `OTEL_EXPORTER_OTLP_ENDPOINT`, such as `http://localhost:4318`, and each request, query, call
and job is sent to that OpenTelemetry collector: Grafana's LGTM, Datadog, Honeycomb. An app that
calls another one with a client shows in the same trace, when both have it set. To see it here:

```sh
docker run --rm -p 127.0.0.1:3000:3000 -p 127.0.0.1:4318:4318 grafana/otel-lgtm
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 artery dev      # then http://localhost:3000, Explore, Tempo
```

Without it nothing is kept or sent. What leaves and what does not is in the README of
`artery.telescope.otlp`; the settings are in `running.blood`.

## Jobs

`artery make:job SendWelcome email:str` writes `jobs/send_welcome.blood` and a test, and adds its
line to `jobs/run.blood`. Ask for one where there is a `sql.Db`:

```blood
let _ = artery.queue.sql.push(SendWelcome { email: user.email.clone() })?
```

The workers run beside the server, two jobs at once (`WORKERS`, up to 64). `WORKERS=0` runs the
server alone; `starter work` runs the workers alone, as a second process on the same database,
once the server has made the tables. A job runs at least once: one cut off by a crash runs again,
after up to 30 seconds. A failure is printed in the terminal and tried again; one given up is in
the Jobs tab of `/telescope`, to try again or delete.

The e-mails of sign up and passwords are jobs (`jobs/send_email.blood`), so a request does not
wait for the mail server:

- The request queues the message before it answers. If the database refuses, the e-mail is lost,
  the terminal says so, and the person asks for another with "forgot password". The same if the
  process dies between saving an account and queuing its e-mail.
- **The row holds the whole message, and its link is a secret.** It is deleted when sent. One
  given up, after ten tries in about 40 minutes, is kept for a day. With no workers running,
  rows stay until some do. Treat the database and its backups accordingly. The dashboard never
  shows a job's data.
