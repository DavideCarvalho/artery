# Getting started

[Artery](/docs/framework/) is the framework for [Blood](https://blood-lang.org):
batteries included. Controllers, an ORM, pages, jobs, cache, mail and API docs, and
[ten libraries](/docs/modules/#group-libraries) that come with it, such as AuthKit for accounts and
Telescope for telemetry. All written in Blood, released together and made to work together.

> **Early pre-alpha.** Artery works on Blood 0.0.28, and inherits its young
> cryptography: `artery.hash`, `artery.encryption` and `artery.crypto` sit on
> `std.crypto`, which is unaudited. Do not use them to protect production
> secrets yet.

## Install Blood

Artery runs on the Blood toolchain. If you don't have `blood` yet:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh &&
  sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

| Platform | Needs |
| --- | --- |
| macOS 15+ on Apple Silicon | Xcode Command Line Tools |
| Linux x86-64 | glibc 2.27+, Clang 16+, an Intel Haswell or AMD Zen CPU or newer |
| Linux arm64 | glibc 2.27+, Clang 16+, an AWS Graviton2 or Raspberry Pi 5 CPU or newer |
| Windows 10/11 x86-64 | Experimental — see the Windows bootstrap guide in the Blood repository |

## Start an app

```sh
curl -fsSL https://davidecarvalho.github.io/artery/install.sh | sh
artery new shop
cd shop && artery dev
```

The first line downloads Artery and builds its command, so it needs `git` and takes a minute.
Open http://localhost:3333. The app has a controller with its model, sign up and sign in,
background jobs, API docs at `/docs`, a [dashboard](/docs/modules/telescope-ui/) at `/telescope`,
and a folder for your pages. E-mails are printed in the terminal until you give it a mail server.

`artery dev` builds the app again each time you save, and the one from before keeps answering
until the new one is ready. Its data is in SQLite; `artery new shop --postgres` uses PostgreSQL,
and `--mysql` MySQL or MariaDB. Add `--redis` when several servers will run the app, so that what
happens on one shows at once on the pages of all.

For pages in React, Vue or Svelte, add `--inertia react` (or `vue`, `svelte`) and run
`npm install` once. `artery dev` then runs Vite too: a change to a page shows at once, and a
change to a controller reloads the browser by itself. See [Inertia](/docs/modules/inertia/).
The first visit of a page is [drawn on the server](/docs/modules/inertia-ssr/), and in production too if you
run the Node process that `artery build` writes.

Then grow it:

```sh
artery make:crud Post title:str body:str published:bool
artery make:job SendWelcome email:str
```

The first writes the model, its table, a controller, a test and a list 20 to a page with `?q=` to
search (`--full-text` makes it an [index](/docs/modules/orm/#full-text-search)). In an app with pages it writes the screens too: list, form, and one to read. See
[Command line](/docs/modules/cli/).

## Change a table

Add the field to the model, and write what changes in the database:

```sh
artery make:migration add_slug_to_posts slug:str
artery db:migrate
```

`artery db:rollback` undoes it, `artery db:status` lists what ran, and `artery db:seed` writes your
first rows. A test in the app says when a model and its table do not agree.

## Put it on a server

A new app has a `Dockerfile` and answers `/health`. [Deploy](/docs/modules/deploy/) has the rest:
HTTPS, settings, backups, and updating without losing requests.

## Add Artery to a project

For the whole framework, put this in your `package.blood`:

```blood
Package {
    name: "app"
    deps: [
        Dep {
            name: "artery.all"
            source: .Git { url: "https://github.com/DavideCarvalho/artery.git", tag: "v0.32.0", path: "packages/artery-all" }
            caps: [.Clock, .Random, .Stdio]
        }
    ]
    grants: [
        Grant { via: ["artery.all", "artery.authkit"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-authkit" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.chat"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-chat" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.crypto"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-crypto" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.encryption"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-encryption" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.hash"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-hash" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.login"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-login" }, caps: [.Clock, .Random] }
        Grant { via: ["artery.all", "artery.mail.terminal"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-mail-terminal" }, caps: [.Stdio] }
        Grant { via: ["artery.all", "artery.telescope.ui"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-telescope-ui" }, caps: [.Clock] }
        Grant { via: ["artery.all", "artery.web"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-web" }, caps: [.Random] }
        Grant { via: ["artery.all", "artery.orm"], source: .Git { url: "https://github.com/DavideCarvalho/artery.git", path: "packages/artery-orm" }, caps: [.Clock] }
        Grant { via: ["artery.all", "artery.orm", "sql"], source: .Blood, caps: [.Clock] }
    ]
}
```

Then download it:

```sh
blood pkg lock
```

Blood asks you to approve what a package may use. `Random` is for the modules
that generate keys, salts and tokens, `Clock` is for timestamps, and
`Stdio` is for printing e-mails while you develop.
Artery asks for nothing else: no disk and no network.

To add a single module instead, name it. This also brings what it depends on:

```sh
blood pkg add github:DavideCarvalho/artery@v0.32.0 --name artery.lock --path packages/artery-lock
```

Check that it works with a test in `app.blood`:

```blood
namespace app

test "a second worker cannot take the lock" {
    provide { artery.diagnostics.Events.Silent } {
        let locks = artery.lock.Manager.new()
        assert locks.acquire("invoice:42", "worker-a", .None, 1_000).is_some()
        assert locks.acquire("invoice:42", "worker-b", .None, 1_250).is_none()
    }
}
```

```sh
blood test
```

> **What 0.32.0 is.** Young, and honest about it. The ORM, the server, login, jobs, files, shared
> state, workflows and payments keep their data in SQLite, PostgreSQL, MySQL or MariaDB. The CMS, collaboration
> and the central Telescope server still keep theirs in memory.
> The drivers for Claude, OpenAI, Stripe, S3, Google and GitHub, and the one that sends mail, were
> only tested against servers of our own, not the real services. The server has no TLS: put
> [Caddy in front](/docs/modules/deploy/). Each module page lists what is left out. Expect breaking
> changes between versions.

## Make the modules work together

Provide `artery.app.App.Standalone` around your program and every event is
recorded in Telescope, agents respect the user's permissions, payments are
repeated safely, and flags and config are cached. One configuration decides which.
See [App](/docs/modules/app/).

## Write a controller

A [controller](/docs/modules/controller/) is a service: each operation says its route, what it
takes and what it answers. Put the rules on the structs, with
[Validation](/docs/modules/validate/).

```blood
@derive(artery.Input)
struct NewPost { @artery.Input(trim: true, min: 3, max: 120) title: str }

@derive(artery.Controller)
service Posts {
    /// Write a post.
    @artery.post(path: "/posts", status: 201)
    fn create_post(body: NewPost) -> Post fails { artery.Failure }
}

layer PostsController: Posts needs { sql.Db, std.sys.Clock, artery.diagnostics.Events } {
    fn create_post(body: NewPost) -> Post fails { artery.Failure } {
        Post.create(Post { title: body.title.clone() })?
    }
}
```

The service lists the routes and the layer says what they do. `Post` is a model of the
[ORM](/docs/modules/orm/): `Post.find_or_fail(id)?` answers 404 when there is none.

The name of a parameter says where it comes from: `params`, `query`, `body`, `headers` or
`cookies`. A request that is wrong answers 422 with everything wrong with it. From the same
services, `artery.Docs` serves [OpenAPI](/docs/modules/openapi/) documentation at
`/docs`. `examples/blog` is a whole API written this way.

## Let people sign in

[AuthKit](/docs/modules/login/) has sign up, e-mail confirmation, sign in and forgotten passwords,
as routes under `/auth`. In a controller, `artery.login.require(ctx)?` is who is signed in, or 401.
[Login in the database](/docs/modules/login-sql/) keeps the accounts, and
[Mail over SMTP](/docs/modules/mail-smtp/) sends the e-mails.

A new app also signs people in with a [passkey](/docs/modules/login-passkeys/): a fingerprint, a face
or a device PIN, and no password. Its account page lists sessions, changes the e-mail and deletes the
account. Put `AUTH_KEY` in `.env` for a second factor, with a QR code and "remember this device", and
the keys of [Google or GitHub](/docs/modules/login-oauth/) for their buttons.

### Let a phone app or a script in

A person makes API tokens on the account page, or with `/auth/tokens`. A route takes them by naming
what the token must be able to do:

```blood
let user = artery.login.require_ability(ctx, "notes:write")?
```

It takes who is signed in too. Routes that ask with `require` never take a token.

## Find by words

`matching` finds rows by the words somebody typed, best first, using an index of the database:
`acao` finds `ação`, and the last word may be half typed.

```blood
Post.query().matching(query.q).latest_page(query.page, 20)?
```

One line of a migration makes the index: `t.full_text(["title", "body"])`. See
[Full-text search](/docs/modules/orm/#full-text-search).

## Receive files and answer other sites

A `files` parameter takes uploads, checked for size before your code runs.
[Media](/docs/modules/media/) keeps them, in a folder or in S3: `Media.attach("users", user.id, "avatar", files.photo)?`.
[Thumbnails](/docs/modules/media-images/) makes smaller sizes in the background, and the place
where a photo was taken is removed from it.

Large files go in pieces and [go on where they stopped](/docs/modules/media/#uploads-that-resume)
after a lost connection, with `tus-js-client` in the page. Behind Caddy or nginx,
[the proxy sends the files](/docs/modules/deploy/#downloads-the-proxy-sends-the-files), so a large
download takes no memory of the app. `artery.server.Folder` serves a folder. [CORS and CSRF](/docs/modules/web/) says which other sites may read your
answers, and stops them from acting as your visitors.

## Work after the answer

[Jobs](/docs/modules/queue/) are saved in your database, in the same transaction as your data, and
run by workers. One that fails is tried again; `kill -9` loses none.
Work with a time of its own takes one line in `workers.blood`, and runs once however many servers
there are:

```blood
artery.queue.cron("0 8 * * mon-fri", "America/Sao_Paulo", SendDigest {})
```

[Durable workflows](/docs/modules/durable-sql/#schedules) take [cron](/docs/modules/cron/) too, for work
of several steps. [Jobs in the database](/docs/modules/queue-sql/) has the workers. A new app runs them beside the server, and
the dashboard shows what failed, with a button to try again.

## Call another service

`artery make:client Billing https://billing.example.com` declares another service's API as a
controller is declared. A controller that `needs { Billing }` calls it, with a time limit, new tries
and a stop when it is down. See [HTTP client](/docs/modules/client/).

## Run something by hand

`artery make:command close_month month:str` writes a command of your app, and
`artery run close-month 2026-12` runs it; on a server, `./shop run close-month 2026-12`.
`artery routes` lists every address the app answers. For a link that expires, in an e-mail or for
a download, see [Signed links](/docs/modules/links/).

## Tell somebody

```sh
artery make:notification CommentAdded post_id:i64 author:str
```

```blood
let _ = artery.notify.sql.notify(post.owner_id, CommentAdded { post_id: post.id, author })?
```

It shows in the app without reloading, and goes by e-mail unless the person turned that off. The
first one also adds the bell to an app with pages. See [Notifications](/docs/modules/notify-sql/).

## Work in teams

```sh
artery make:teams
```

People make teams, give roles and invite others by e-mail. To keep your own rows inside a team, put
it in the path, `/api/teams/:team/posts`, and ask:

```blood
let team = artery.teams.current(ctx)?                          // 404 for a team that is not theirs
Post.query().where(sql"team_id = ${team.id}").rows()?
```

See [Teams](/docs/modules/teams/).

## Write together

```sh
artery make:documents
npm install
```

Several people write in one document at once, as in Google Docs, with their names at their cursors and
versions to go back to. It needs an app with pages, `--inertia react`, `vue` or `svelte`; a new one can
have it from the start with `--documents`. Who may open a document is one function:

```blood
fn may_open(user: artery.login.User, document: Document) -> Option<artery.yjs.server.Access> {
	if document.created_by == user.email { .Some(.Write) } else { .Some(.Read) }
}
```

See [Documents that people edit together](/docs/modules/cli/#documents-that-people-edit-together).

## Speak their language

The words of the app are in `messages/en.json` and `messages/pt-BR.json`:

```blood
artery.i18n.t("notes.total", [artery.i18n.count(notes)])     // 3 notes, or 3 notas
```

The language is the one the person chose, or else their browser's. Rule errors and login e-mails
follow it too. For another language add its file, such as `messages/es.json`: 16 have their plurals,
numbers and dates ready. See [Translations](/docs/modules/i18n/).

## Share what is in memory

[Shared state](/docs/modules/state/) keeps cache, request limits, locks and sessions in your
database, so they survive a restart and every server sees the same:

```blood
artery.state.Limit.allow("comment:${user.id}", 3, 60)?     // a fourth in a minute answers 429
```

With [Redis](/docs/modules/state-redis/) the controllers stay the same, and
[real time](/docs/modules/broadcast-redis/) crosses servers.

## Test a route

```blood
let made = client.post("/posts", NewPost { title: "Hi", body: "There" })?
let _ = made.status(201)?.has("title", "Hi")?
```

[Testing](/docs/modules/testing/) asks your routes without opening a port. `artery make:crud` writes
these for you.

## Run a server

[Server](/docs/modules/server/) serves the router over HTTP, and
[Config in the database](/docs/modules/config-sql/) keeps configuration in a database. They are
separate packages, so that a project without a network or a database does not have to
allow either. `examples/config-server` in the repository puts both together.

## Change it while it runs

[Config of several apps](/docs/modules/config-fleet/) and [Flags of several apps](/docs/modules/flags-fleet/)
have one app keep the configuration and the flags of the others. A change on its page, at
`/telescope/config` or `/telescope/flags`, reaches the apps that follow it at once, and none of them
is started again. The addresses of the services they call, the keys to
[encrypt those calls](/docs/modules/client-sealed-fleet/) and [the database](/docs/modules/swap/) can
change in the same way. `examples/hub` in the repository has all of it.

## Answer many at once

`serve` answers one request after another, which is fast when answers come from memory.
`serve_many` answers on as many threads as you say, each with its own database connection, for
answers that take time. It also sends an answer while it is being made: write it with
`artery.http.stream`, in a controller or anywhere else, and stop when nobody reads any more.
See [Server](/docs/modules/server/#many-requests-at-once).

## Go live

`serve_live` serves the same site and keeps [WebSocket](/docs/modules/websocket/) and
[server-sent events](/docs/modules/sse/) connections open. Publish to a topic with
[Broadcast](/docs/modules/broadcast/) and it reaches both. `serve_live_many` does it while many
threads answer the requests. `examples/live` is a small chat.

To see requests, queries and jobs in Grafana or Datadog, set `OTEL_EXPORTER_OTLP_ENDPOINT`: a new app
sends them [to OpenTelemetry](/docs/modules/telescope-otlp/), and apps that call each other show in
one trace. Telescope can also show [several apps](/docs/modules/telescope-fleet/) in one dashboard.

## Take payments

[Payments](/docs/modules/payments/) has charges, refunds and subscriptions,
[Payments in the database](/docs/modules/payments-sql/) keeps them through a crash, and
[Stripe](/docs/modules/payments-stripe/) is a gateway for them. It takes cards, and refuses a live
key until you allow it.

## Offer an API

```sh
artery make:graphql Post
```

It writes `graphql/posts.blood`, a controller for a model you have: `list_posts`, `find_post`,
`create_post`, `edit_post`, `delete_post`, and `post_changed`, which tells open pages when a post
changes, also from your ordinary routes. Open `/graphql` for the playground. Anybody may use them
until you put `authorized: true` on an operation.
A page whose connection drops is sent what it missed when it
[comes back](/docs/modules/graphql/#coming-back-after-a-dropped-connection).

[GraphQL](/docs/modules/graphql/) builds one from your structs and services, next to your controllers, with a
playground. [MCP](/docs/modules/mcp/) does the same for agents.

[Library API](/docs/modules/api/) adds the modules of Artery to yours: list payments, flags or
Telescope, and they answer over REST, GraphQL and MCP with one set of permissions.

## Keep your data in a database

[ORM](/docs/modules/orm/) turns a struct into a model with queries, relations and
transactions. It comes with the framework; add the database driver you want.
`examples/blog` is a small API built with it.

Twelve modules keep theirs there too, on SQLite, PostgreSQL, or
[MySQL and MariaDB](/docs/modules/mysql/). Each has a `migrations` function
to add its tables to yours, and several processes may share the database:

| Module | What stays |
| --- | --- |
| [Durable in the database](/docs/modules/durable-sql/) | Workflows. Kill the process and another continues where it stopped |
| [Payments in the database](/docs/modules/payments-sql/) | Charges, refunds and subscriptions. A crash neither charges twice nor forgets |
| [Permissions in the database](/docs/modules/authz-sql/) | Roles and permissions, checked with one query |
| [Flags in the database](/docs/modules/flags-sql/) | Every version of your feature flags, and who changed what |
| [Config in the database](/docs/modules/config-sql/) | Every version of your configuration, secrets encrypted |
| [Login in the database](/docs/modules/login-sql/) | Accounts and sessions |
| [Teams in the database](/docs/modules/teams-sql/) | Who is in which team, and who was invited |
| [Shared state](/docs/modules/state/) | Cache, limits, locks and sessions |
| [Media in the database](/docs/modules/media-sql/) | Which file is whose |
| [Notifications](/docs/modules/notify-sql/) | What people were told, and what they want by e-mail |
| [Jobs in the database](/docs/modules/queue-sql/) | Work to do, and what failed |
| [Chat in the database](/docs/modules/chat-sql/) | Conversations with a model, and the actions they wait for |

`examples/orders` puts three of them in one file, and its script kills a worker in the middle
of an order.

## Run the API and the workers apart

With [Durable in the database](/docs/modules/durable-sql/), one program can be the API, a worker or both,
as an environment variable says. The API only starts, signals and reads workflows; workers
execute them. Start as many as you like, say which workflows each takes, and stop them with
SIGTERM: another goes on at once. `examples/orders` does this.

## Use a model

[AI](/docs/modules/ai/) asks for text, for a stream, or for a value of your own type, checked with
its own rules. The model is a layer: [Claude](/docs/modules/ai-anthropic/) or
[OpenAI](/docs/modules/ai-openai/). [Agent](/docs/modules/agent/) adds tools, written as a service
like a controller, with permissions and approvals.

[Chat](/docs/modules/chat/) puts it in a page: it is the server of `useChat`, from the Vercel AI
SDK. The answer arrives as it is written, tools that change something ask the person first, and
[Chat in the database](/docs/modules/chat-sql/) keeps the conversations. `examples/chat` runs without a key.

## Work on Artery itself

```sh
git clone https://github.com/DavideCarvalho/artery.git
cd artery
blood test
```

## Layout

```text
workspace.blood       Workspace { members: ["packages/*"] }
packages/             one Blood package per module
  artery/               artery (controllers and inputs)
  artery-all/           artery.all (every module in one package)
  artery-cache/         artery.cache
  artery-http/          artery.http
  artery-diagnostics/   artery.diagnostics  (the event bus)
  ...                   78 packages in total
examples/blog/        a blog API that uses many modules together
examples/tour/        the code shown on the landing page
site/                 this site — landing page + docs, zero dependencies
PORTING.md            Blood rules and pitfalls used while building Artery
```

Every package is self-contained: `package.blood` (name and version), the
implementation in a `*.blood` file, sibling tests in `*_tests.blood`, and a
`README.md` that documents its public API, behaviour and deliberate omissions.

## Commands

Run everything from the workspace root:

```sh
export PATH="$HOME/.blood/bin:$PATH"

blood check                             # type-check the whole workspace
blood test                              # run every module's tests (native)
blood test --engine vm                  # same suite on the VM engine
blood lint packages examples            # linter across every module
blood test packages/artery-lock         # one module
blood test --engine vm packages/...     # VM engine (no clang needed)
```

`package.lock` is made with Blood 0.0.28. With another version, run `blood pkg lock` first.

Test suites that touch host cryptography or shared state are refused by the VM
engine (`host effects require native execution`) and run natively. The module
pages list the counts for both engines.

## What you get out of the box

Artery is **batteries included**, the Blood way. There is no plugin to install
to get a cache, a lock, a rate limit, feature flags, authorization, sessions,
HTTP routing, a database layer, durable workflows, payments, media, CMS, collaboration
or an agent loop. They are tested together and carry one version number, and each one
publishes what it does, so you can follow a request through all of them.

- [Built-in modules](/docs/modules/) — every module, its namespace and its API.
- [What is Artery?](/docs/framework/) — how the modules fit together.
- [ORM](/docs/modules/orm/) — models, relations and transactions.
- [Events](/docs/events/) — follow what every module does.
- [Lock](/docs/modules/lock/) — the smallest complete module and a good first read.

## How the pieces fit

- **Value-first cores.** Modules are synchronous, in-process Blood packages with
  no hidden async or I/O. A module is something you call, pass through `needs`
  or store in a struct.
- **One event bus.** Every module emits `DiagnosticEvent` envelopes on
  `artery:<module>:<event>` (and `:start` / `:end` / `:error` for spans). Subscribe
  by module, event, phase or whole channel with a `Handler`.
- **Explicit inputs.** Time arrives as `now_ms: u64`; randomness, ids and seeds
  come from the caller; state lives in in-memory stores behind traits.
- **Typed failures.** Each module exposes one error enum, compatible with `fails`
  and `?` propagation.

## Or hand it to your coding agent

Paste this into your agent:

```text
Set up Blood from https://github.com/anomalyco/blood and read its skill.
Then clone https://github.com/DavideCarvalho/artery and read PORTING.md and the
package READMEs before changing any module.
```

Blood ships a skill file and offline guide cards, so an agent can work without
network access. From a terminal with Blood installed: `blood guide`,
`blood map 'artery.*'` and `blood check`.

## Next steps

Pick what your app needs from [Built-in modules](/docs/modules/), then read
[App](/docs/modules/app/) to link them. If you are porting or adding a
module, [PORTING.md](https://github.com/DavideCarvalho/artery/blob/main/PORTING.md)
records the Blood rules that keep the workspace green.
