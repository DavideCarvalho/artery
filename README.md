# Artery

**Artery is the batteries-included framework for [Blood](https://blood-lang.org).**
Controllers with validation and docs, an ORM, pages in React, Vue or Svelte, jobs, cron, cache, rate
limits, sessions, e-mail, notifications, real time, translations and tests.

It comes with ten libraries, which also work alone in a project you have: **AuthKit** (accounts),
**Telescope** (telemetry), **Durable** (work that goes on after a crash), **Media**, **Payments**,
**Authz**, **Flags**, **CMS**, **Collaboration** and **AI**. All of it is written in Blood, released
together and made to work together.

```blood
@derive(artery.Controller)
service Posts {
    /// Published posts, newest first.
    @artery.get(path: "/posts")
    fn list_posts(query: Page) -> Vec<Post> fails { artery.Failure }

    /// Write a post.
    @artery.post(path: "/posts", status: 201)
    fn create_post(body: NewPost) -> Post fails { artery.Failure }
}
```

Use one module by itself, or let [`artery.app`](packages/artery-app) link them with one
configuration. Each one publishes an event for what it does, so logs, metrics, audit
trails and tests read the same stream.

This repository is a monorepo: the framework packages live in `packages/` and
the landing page + documentation site live in `site/`.

- Website / docs: **https://davidecarvalho.github.io/artery/**
- Repository: **https://github.com/DavideCarvalho/artery**

Blood is an early pre-alpha systems language (`https://blood-lang.org`,
`github.com/anomalyco/blood`, toolchain `0.0.30`). Each module here is a
self-contained Blood package: synchronous core, explicit `now_ms: u64` clocks,
caller-supplied randomness, in-memory stores behind traits, typed errors, and
sibling tests that run under `blood test`. Nothing depends on Node, Adonis IoC,
Lucid/Redis drivers, React dashboards or vendor SDKs — those host-specific
parts are listed as deliberately left out in each package's `README.md`.

## Start an app

```sh
curl -fsSL https://davidecarvalho.github.io/artery/install.sh | sh
artery new shop                    # --postgres or --mysql, --inertia react|vue|svelte, --redis, --documents
cd shop && artery dev
artery make:crud Post title:str body:str published:bool
```

[Getting started](https://davidecarvalho.github.io/artery/docs/start/) has the rest, and how to add
Artery, whole or one module, to a project you have:

```sh
blood pkg add github:DavideCarvalho/artery@v0.32.1 --name artery.lock --path packages/artery-lock
```

## Layout

```text
workspace.blood              Workspace { members: ["packages/*"] }
PORTING.md                   Playbook + Blood rules and pitfalls
packages/
  artery/                    artery                     controllers and inputs: routes, rules, answers and /docs
  artery-all/                artery.all                 every module in one package
  artery-cli/                artery.cli                 the `artery` command: new apps (with React, Vue or Svelte pages), `dev`, models and migrations
  artery-app/                artery.app                 one configuration that links the modules
  artery-lock/               artery.lock                named mutexes & leases
  artery-cache/              artery.cache               TTL/tags/LRU cache + manager
  artery-limiter/            artery.limiter             fixed-window rate limits
  artery-links/              artery.links               signed links that expire
  artery-state/              artery.state               cache, limits, locks and sessions in SQLite, PostgreSQL or MySQL
  artery-redis/              artery.redis               a connection to Redis that comes back
  artery-state-redis/        artery.state.redis         the same four stores in Redis
  artery-login/              artery.login               accounts: sign up, sign in, password reset
  artery-login-sql/          artery.login.sql           accounts in SQLite, PostgreSQL or MySQL
  artery-login-oauth/        artery.login.oauth         sign in with Google, GitHub or OpenID Connect
  artery-login-passkeys/     artery.login.passkeys      sign in with a fingerprint, face or device PIN
  artery-session/            artery.session             session store, flash, cookies
  artery-server/             artery.server              serves the router over HTTP, and static files
  artery-web/                artery.web                 CORS, CSRF and security headers
  artery-config-sql/         artery.config.sql          config versions in a database
  artery-config-fleet/       artery.config.fleet        config kept by a central app, followed by the others while they run
  artery-config-ui/          artery.config.ui           the dashboard of the configuration
  artery-flags-sql/          artery.flags.sql           flags with versions in a database
  artery-flags-fleet/        artery.flags.fleet         flags kept by a central app, followed by the others while they run
  artery-flags-ui/           artery.flags.ui            the dashboard of the flags
  artery-authz-sql/          artery.authz.sql           roles and permissions in a database
  artery-durable-sql/        artery.durable.sql         workflows that survive their process
  artery-cron/               artery.cron                cron expressions and time zones
  artery-queue/              artery.queue               background jobs and their handlers
  artery-queue-sql/          artery.queue.sql           jobs in a database, workers, retries, periodic and cron jobs
  artery-notify/             artery.notify              what a notification says, in the app and by e-mail
  artery-notify-sql/         artery.notify.sql          notifications in a database: bell, e-mail, live updates; MySQL too
  artery-teams/              artery.teams               teams with roles, invitations by e-mail
  artery-teams-sql/          artery.teams.sql           teams in SQLite, PostgreSQL or MySQL
  artery-payments-sql/       artery.payments.sql        charges, refunds and renewals that survive a crash
  artery-payments-stripe/    artery.payments.stripe     Stripe, tested only against a fake
  artery-orm/                artery.orm                 models, relations, transactions and migrations on SQL
  artery-mysql/              artery.mysql               the driver for MySQL and MariaDB, written in Blood
  artery-broadcast/          artery.broadcast           topics, permissions and replay
  artery-broadcast-redis/    artery.broadcast.redis     publish in one process, heard in all
  artery-sse/                artery.sse                 server-sent events
  artery-websocket/          artery.websocket           WebSocket
  artery-api/                artery.api                 the libraries over REST and GraphQL
  artery-graphql/            artery.graphql             a GraphQL API from structs and services
  artery-openapi/            artery.openapi             OpenAPI 3.1, with Scalar, Swagger, Redoc or Elements
  artery-http/               artery.http                router, request/response, middleware
  artery-i18n/               artery.i18n                translations, plurals, numbers, dates and money, e-mails
  artery-inertia/            artery.inertia             Inertia.js pages from controllers, Vite, partial reloads
  artery-inertia-ssr/        artery.inertia.ssr         the first visit of a page, drawn on the server
  artery-hash/               artery.hash                argon2id, scrypt, PHC, fake
  artery-encryption/         artery.encryption          AES-256-GCM / ChaCha20-Poly1305
  artery-context/            artery.context             request context, baggage, traceparent
  artery-config/             artery.config              versioned config, masking, diffs
  artery-flags/              artery.flags               flags, targeting rules, rollouts
  artery-authz/              artery.authz               roles, permissions, policies, cache
  artery-filter/             artery.filter              typed queries and filters
  artery-diagnostics/        artery.diagnostics         the event bus, channels, spans
  artery-resilience/         artery.resilience          retry, breaker, timeout, bulkhead
  artery-telescope/          artery.telescope           entries, sampling, redaction, alerts
  artery-telescope-server/   artery.telescope.server    ingest, dedupe, retention, traces
  artery-telescope-ui/       artery.telescope.ui        the dashboard at /telescope
  artery-client/             artery.client              calls to other services: declared APIs, tries, tests
  artery-client-sealed/      artery.client.sealed       what apps say to each other, encrypted and signed
  artery-client-sealed-fleet/ artery.client.sealed.fleet the keys of those calls, given out by a central app
  artery-telescope-otlp/     artery.telescope.otlp      traces, metrics and logs to OpenTelemetry
  artery-telescope-fleet/    artery.telescope.fleet     one dashboard for several apps
  artery-apps/               artery.apps                apps that call each other: keys, tokens, capabilities
  artery-fleet/              artery.fleet               a library kept by one app for the others, or shown by one for all
  artery-follow/             artery.follow              hears of a change at a central app, and asks now and then
  artery-swap/               artery.swap                another database or Redis while the app runs
  artery-durable/            artery.durable             replayable workflows, children, undoing, events, queues
  artery-durable-ui/         artery.durable.ui          the dashboard of runs and schedules
  artery-durable-fleet/      artery.durable.fleet       runs kept by a central app, workers without a database
  artery-crypto/             artery.crypto              versioned keys, public keys, envelopes, audit
  artery-crypto-fleet/       artery.crypto.fleet        keys kept by a central app, or looked after by one for all
  artery-crypto-sql/         artery.crypto.sql          keys in SQLite, PostgreSQL or MySQL, under a master key
  artery-crypto-ui/          artery.crypto.ui           the dashboard of keys
  artery-authkit/            artery.authkit             PATs, PKCE, passwords, lockout
  artery-media/              artery.media               files that stay: collections, checks, owners, uploads
  artery-media-folder/       artery.media.folder        files in a folder of the server
  artery-media-s3/           artery.media.s3            files in S3 or R2, tried only on this machine
  artery-media-sql/          artery.media.sql           file records in SQLite, PostgreSQL or MySQL
  artery-media-images/       artery.media.images        thumbnails and other sizes of pictures, made by a job
  artery-media-ui/           artery.media.ui            the dashboard of files
  artery-media-fleet/        artery.media.fleet         files kept by a central app, or shown by one for all
  artery-payments/           artery.payments            money, subscriptions, webhooks
  artery-cms/                artery.cms                 collections, drafts, versions
  artery-collaboration/      artery.collaboration       docs, access rules, comments, presence
  artery-yjs/                artery.yjs                 what Yjs writes, read, merged and taken back to a version
  artery-yjs-server/         artery.yjs.server          documents edited by several at once, for the client of Hocuspocus
  artery-yjs-sql/            artery.yjs.sql             those documents and their versions, in SQL
  artery-mcp/                artery.mcp                 tools, schemas, MCP server
  artery-ai/                 artery.ai                  generate_text, generate_object, streams, messages
  artery-ai-anthropic/       artery.ai.anthropic        Claude models
  artery-ai-openai/          artery.ai.openai           OpenAI models, and servers that speak the same
  artery-agent/              artery.agent               agent loop, governance, guardrails
  artery-chat/               artery.chat                the server of useChat: streaming chat with approvals
  artery-chat-sql/           artery.chat.sql            chats in SQLite, PostgreSQL or MySQL
  artery-sail/               artery.sail                local envs, ports, compose
  artery-mail/               artery.mail                the Mailer service, and a layer that keeps mail for tests
  artery-mail-terminal/      artery.mail.terminal       prints mail while you develop
  artery-mail-smtp/          artery.mail.smtp           sends mail over SMTP, tried only against a fake
  artery-mail-preview/       artery.mail.preview        the last e-mails on a page, for development
  artery-testing/            artery.testing             route tests: a client that asks your app
examples/blog/               a blog API: a controller, its docs, ORM, tokens, cache and traces
examples/live/               a chat over WebSocket and server-sent events
examples/chat/               a chat page with useChat, streamed, with approvals
examples/orders/             an API and its workers: orders that survive kill -9
examples/config-server/      a configuration service over HTTP and SQLite
examples/media/              a gallery with thumbnails, on a folder or S3
examples/starter/            the app `artery new` writes
examples/tour/               the code shown on the landing page
examples/state/              cache, limits, locks and sessions among several processes
tools/starter-postgres/      what `artery new --postgres` writes differently
tools/starter-mysql/         what `artery new --mysql` writes differently
tools/starter-inertia/       what `artery new --inertia` writes differently
tools/starter-documents/     what `artery make:documents` writes
site/                        landing page + framework docs (zero dependencies)
  build.mjs                  renders content/ -> site/dist/
  sync-content.mjs           pulls module READMEs into the docs pages
  serve.mjs                  local static preview server (port 4173)
  content/                   markdown sources + events-catalog.json
  assets/                    styles.css, site.js, fonts, SVG art, OG card
.github/workflows/pages.yml  builds site/ and deploys site/dist to GitHub Pages
```

## Running the framework

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check                                    # whole workspace
blood test                                     # every module (native engine)
blood test --engine vm                         # same suite on the VM engine
blood lint packages examples  # linter across every module
blood test packages/artery-lock                # one module
blood test --engine vm packages/artery-lock    # one module (no clang needed)
```

`workspace.blood` pins Blood 0.0.30 and `package.lock` is made with it; an older `blood` offers to
fetch it. To use the one you have: `export BLOOD_TOOLCHAIN=local`, then `blood pkg lock`.

If `/tmp` is under pressure, point the native linker's temp files elsewhere:
`TMPDIR=$PWD/.tmp blood test`.

## Status

Test counts are native-engine results verified per module in an isolated
workspace (same package files, minimal `workspace.blood`). VM results are noted
where the engine refuses host-effect tests (`host effects require native execution`),
which includes every test that records events.

| Module | Package | Tests (native) | VM | Lint | Deliberately left out (see README) |
| --- | --- | --- | --- | --- | --- |
| App | `artery.app` | 16 | 0, 16 refused | 0 | tenant and control-plane layers (need a network) |
| Lock | `artery.lock` | 11 | 10, 1 refused | 0 | Redis/SQL drivers, IoC provider |
| Cache | `artery.cache` | 43 | 0, 43 refused | 0 | Redis/file/DB drivers, grace/stale, timers, IoC |
| Rate limiter | `artery.limiter` | 41 | 37, 4 refused | 0 | Redis/SQL stores, HTTP middleware, IoC |
| Shared state | `artery.state` | 8 | 0, 8 refused | 0 | a size limit for the cache |
| Redis connection | `artery.redis` | 4 | 1, 3 refused | 0 | a pool, Cluster, Sentinel |
| Shared state in Redis | `artery.state.redis` | 2 | 0, 2 refused | 0 | a queue (it stays in SQL), Cluster |
| Broadcast over Redis | `artery.broadcast.redis` | 4 | 2, 2 refused | 0 | presence, a topic's own stream |
| Session | `artery.session` | 52 | 48, 4 refused | 0 | HTTP middleware, signed/encrypted cookies, SQL/Redis stores |
| HTTP | `artery.http` | 60 | 50, 10 refused | 0 | kernel/server runtime, signed cookies, Lucid, IoC |
| Translations | `artery.i18n` | 26 | 2, 24 refused | 0 | artery's own words beyond English and Portuguese |
| Inertia | `artery.inertia` | 37 | 36, 1 refused | 0 | Edge tags |
| Pages drawn on the server | `artery.inertia.ssr` | 2 | 0, 2 refused | 0 | streaming, keeping what was drawn |
| Hash | `artery.hash` | 32 | 17, 15 refused | 0 | bcrypt driver, argon2 v16 generation, IoC |
| Encryption | `artery.encryption` | 20 | 14, 6 refused | 0 | CBC/AES-SIV, message builder expiry, IoC |
| Context | `artery.context` | 44 | 33, 11 refused | 0 | IoC provider, config singleton, HTTP middleware |
| Config | `artery.config` | 62 | 55, 7 refused | 0 | HTTP routes/admin, vault resolvers, SQL stores |
| Flags | `artery.flags` | 73 | 69, 4 refused | 0 | stats module, queues, HTTP/dashboard |
| Authorization | `artery.authz` | 68 | 62, 6 refused | 0 | HTTP middleware/admin, Redis stores, Cerbos transport |
| Filter | `artery.filter` | 64 | 59, 5 refused | 0 | Lucid/ORM integration, HTTP binding, UI |
| Events & diagnostics | `artery.diagnostics` | 36 | 32, 4 refused | 0 | Node diagnostics_channel, OTel exporters, Redis transports |
| Resilience | `artery.resilience` | 47 | 43, 4 refused | 0 | Redis/SQL circuit stores, async cancellation, IoC |
| HTTP client | `artery.client` | 20 | 0, 20 refused | 0 | streaming, multipart, cookies, kept connections |
| Encrypted calls between apps | `artery.client.sealed` | 9 | 0, 9 refused | 0 | browsers, the APIs of others |
| Keys for those calls | `artery.client.sealed.fleet` | 2 | 0, 2 refused | 0 | knowing whether an app follows |
| Telescope | `artery.telescope` | 59 | 46, 13 refused | 0 | HTTP/SSE server, watchers, non-memory stores |
| Telescope server | `artery.telescope.server` | 22 | 19, 3 refused | 0 | network transports, SQL/Redis persistence, UI |
| Telescope to OpenTelemetry | `artery.telescope.otlp` | 23 | 13, 10 refused | 0 | gRPC, protobuf, compression, a job in the trace of its request |
| Telescope dashboard | `artery.telescope.ui` | 31 | 4, 27 refused | 0 | the caller's address, charts over time |
| Telescope for several apps | `artery.telescope.fleet` | 27 | 4, 23 refused | 0 | storage, jobs of another app, one list of all apps |
| Apps that call each other | `artery.apps` | 11 | 11 | 0 | signed requests, expiry |
| A library for several apps | `artery.fleet` | 5 | 4, 1 refused | 0 | brokers, apps of other Artery versions |
| Following a central app | `artery.follow` | 3 | 3 | 0 | Redis or a queue between them |
| Another database while it runs | `artery.swap` | 1 | 0, 1 refused | 0 | copying data |
| Durable workflows | `artery.durable` | 81 | 72, 9 refused | 0 | external scheduler/queue drivers, IoC |
| Durable dashboard | `artery.durable.ui` | 10 | 10 | 0 | live updates without asking, charts |
| Workflows of several apps | `artery.durable.fleet` | 11 | 1, 10 refused | 0 | TLS between machines, workers in other languages |
| Cron expressions | `artery.cron` | 14 | 14 | 0 | seconds, the history of time zones |
| Background jobs | `artery.queue` | 13 | 13 | 0 | batches, chains, rate limits |
| Crypto | `artery.crypto` | 67 | 56, 11 refused | 0 | post-quantum, RSA and P-256 keys, cloud KMS, browser code |
| Keys in the database | `artery.crypto.sql` | 4 | 1, 3 refused | 0 | encrypted columns of the ORM, exporting a key |
| Keys of several apps | `artery.crypto.fleet` | 3 | 1, 2 refused | 0 | a run between machines with TLS |
| Crypto dashboard | `artery.crypto.ui` | 14 | 13, 1 refused | 0 | who, of the people it lets in, made a change |
| AuthKit | `artery.authkit` | 68 | 64, 4 refused | 0 | OIDC/OAuth endpoints, DB adapters, admin API |
| Media | `artery.media` | 57 | 46, 11 refused | 0 | Drive/Lucid/HLS, streaming |
| Media dashboard | `artery.media.ui` | 11 | 10, 1 refused | 0 | a run against S3, folders, moving files |
| Files of several apps | `artery.media.fleet` | 3 | 0, 3 refused | 0 | a run against S3, uploads that resume |
| Media on a folder | `artery.media.folder` | 8 | 0, 8 refused | 0 | streaming |
| Media on S3 | `artery.media.s3` | 10 | 6, 4 refused | 0 | a run against AWS, R2 or MinIO, streaming, temporary AWS credentials |
| Media records | `artery.media.sql` | 7 | 1, 6 refused | 0 | other databases |
| Picture sizes | `artery.media.images` | 15 | 6, 9 refused | 0 | HEIC/AVIF, lossy WebP, video, sizes on demand |
| Payments | `artery.payments` | 88 | 41, 47 refused | 0 | drivers for other gateways, IoC |
| CMS | `artery.cms` | 43 | 39, 4 refused | 0 | admin UI, HTTP routes, SQL/Lucid persistence |
| Collaboration | `artery.collaboration` | 51 | 45, 6 refused | 0 | Redis, HTTP/WS routes, React client |
| Yjs documents | `artery.yjs` | 11 | 10, 1 refused | 0 | writing in a document, version 2 of the format |
| Documents edited together | `artery.yjs.server` | 7 | 0, 7 refused | 0 | hooks |
| Those documents in SQL | `artery.yjs.sql` | 3 | 0, 3 refused | 0 | |
| Notifications | `artery.notify` | 2 | 2 | 0 | push to phones, SMS, chat apps |
| Notifications in SQL | `artery.notify.sql` | 16 | 0, 16 refused | 0 | digests |
| Teams | `artery.teams` | 14 | 3, 11 refused | 0 | a team-scoped `make:crud` |
| Teams in SQL | `artery.teams.sql` | 6 | 2, 4 refused | 0 | a killed database server |
| Broadcast | `artery.broadcast` | 19 | 16, 3 refused | 0 | presence, wildcard topics |
| Server-sent events | `artery.sse` | 8 | 8 | 0 | subscribe and unsubscribe on an open stream |
| WebSocket | `artery.websocket` | 21 | 21 | 0 | compression, subprotocols |
| GraphQL | `artery.graphql` | 105 | 90, 15 refused | 0 | interfaces and unions from derives, uploads, the single connection mode of graphql-sse |
| Library API | `artery.api` | 18 | 17, 1 refused | 0 | writes, CORS, an OpenAPI page |
| MCP | `artery.mcp` | 55 | 53, 2 refused | 0 | resources, prompts, sessions, streaming |
| AI | `artery.ai` | 30 | 17, 13 refused | 0 | provider SDKs (network) |
| Agent | `artery.agent` | 65 | 37, 28 refused | 0 | provider SDKs (network), HTTP routes, UI |
| Sail | `artery.sail` | 29 | 26, 3 refused | 0 | Docker execution, CLI commands, HTTP proxy runtime |
| Server | `artery.server` | 33 | 7, 26 refused | 0 | TLS, HTTP/2, streamed uploads, compression, sockets answered by other threads |
| ORM | `artery.orm` | 114 | 13, 101 refused | 0 | pivot extras, grouped counts, row locks, changing a column's type |
| MySQL and MariaDB | `artery.mysql` | 23 | 6, 17 refused | 0 | IPv6, compression, cursors, older servers than 8.4 and 11.4 |
| Config in SQL | `artery.config.sql` | 16 | 1, 15 refused | 0 | tenant keys |
| Config of several apps | `artery.config.fleet` | 4 | 1, 3 refused | 0 | a queue in place of the stream |
| Config dashboard | `artery.config.ui` | 15 | 14, 1 refused | 0 | what each version changed, rules for each person |
| Flags in SQL | `artery.flags.sql` | 23 | 1, 22 refused | 0 | storing exposures |
| Flags of several apps | `artery.flags.fleet` | 3 | 1, 2 refused | 0 | a queue in place of the stream |
| Flags dashboard | `artery.flags.ui` | 18 | 16, 2 refused | 0 | editing segments, layers and metrics, renaming |
| Permissions in SQL | `artery.authz.sql` | 23 | 1, 22 refused | 0 | parallel writes |
| Durable in SQL | `artery.durable.sql` | 81 | 2, 79 refused | 0 | renewing a lease during a step |
| Controllers and inputs | `artery` | 64 | 62, 2 refused | 0 | path prefix, streamed uploads, regular expressions, async rules |
| OpenAPI | `artery.openapi` | 24 | 24 | 0 | webhooks, callbacks |
| Web | `artery.web` | 10 | 10 | 0 | per-path CORS, tokens tied to a session |
| Jobs in SQL | `artery.queue.sql` | 7 | 0, 7 refused | 0 | a history of done jobs |
| Payments in SQL | `artery.payments.sql` | 54 | 1, 53 refused | 0 | pruning |
| Stripe | `artery.payments.stripe` | 20 | 9, 11 refused | 0 | a run against Stripe itself, Connect, Checkout, Pix, boleto |
| Claude | `artery.ai.anthropic` | 27 | 25, 2 refused | 0 | images, server tools, Bedrock, batches |
| OpenAI | `artery.ai.openai` | 36 | 32, 4 refused | 0 | images, audio, built-in tools |
| Chat | `artery.chat` | 27 | 5, 22 refused | 0 | files in messages, resuming a stream, tools in the browser |
| Chat in SQL | `artery.chat.sql` | 4 | 0, 4 refused | 0 | pruning |
| Command line | `artery.cli` | 67 | 21, 46 refused | 0 | other databases, removing what it wrote |
| Testing | `artery.testing` | 6 | 0, 6 refused | 0 | the server around the routes |
| Mail | `artery.mail` | 11 | 9, 2 refused | 0 | — |
| Mail in the terminal | `artery.mail.terminal` | 3 | 1, 2 refused | 0 | — |
| Mail preview | `artery.mail.preview` | 3 | 0, 3 refused | 0 | production use |
| SMTP | `artery.mail.smtp` | 16 | 9, 7 refused | 0 | a run against a real provider, TLS 1.2, OAuth, pooling |
| Login | `artery.login` | 49 | 12, 37 refused | 0 | "remember me" choices |
| Login in SQL | `artery.login.sql` | 18 | 0, 18 refused | 0 | other databases |
| Sign in with a provider | `artery.login.oauth` | 9 | 0, 9 refused | 0 | a run against Google or GitHub |
| Passkeys | `artery.login.passkeys` | 38 | 21, 17 refused | 0 | attestation, a parent domain as RP ID, algorithms other than ES256 and RS256 |
| Signed links | `artery.links` | 12 | 1, 11 refused | 0 | single use, withdrawing one link |
| **Total** | **103 packages** | **2,815** | **1,721, 1,094 refused** | **0** | |

Every module's `README.md` maps the public API, behaviour notes, deviations and
the exact omitted surface.

## The docs site

`site/` is a zero-dependency static site (plain Node >= 20, hand-written CSS/JS,
self-hosted OFL fonts). It documents Artery only: getting started, what Artery
is, the event bus, and a reference page for each package.

```sh
node site/sync-content.mjs   # regenerate content/framework/modules/*.md from packages/*/README.md
node site/build.mjs          # build site/dist/ (landing, docs, search index, sitemap, llms.txt, 404)
node site/serve.mjs          # preview at http://127.0.0.1:4173/
```

- `sync-content.mjs` reads `packages/*/README.md` from this workspace (override
  with `FRAMEWORK_REPO`) and presents each as a built-in Artery module page.
  Run it whenever a package README changes, then commit the synced markdown.
- `build.mjs` expands the markers `{{EVENT_CATALOG}}`, `{{MODULE_INDEX}}`,
  `{{MODULE_GROUPS}}` and `{{FRAMEWORK_DIAGRAM}}`, and warns — skipping the
  page — when a markdown file is missing.
- `site/content/events-catalog.json` is the single source of truth for the
  landing-page event explorer and the catalog table in `docs/events/`:
  Wire format `artery:<module>:<event>`, each module with its namespace
  `artery.<module>` and the events it emits with level (`info` / `warn` /
  `error`).
- `site/content/start.md`, `site/content/framework/index.md`,
  `site/content/framework/events.md`, `site/content/framework/modules.md` are
  written by hand.
- The social card is `site/og-card.html`, rendered to
  `site/assets/img/card.jpg` (1200x630) with headless Chrome:

```sh
google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --window-size=1200,630 --screenshot=/tmp/card.png "file://$PWD/site/og-card.html"
magick /tmp/card.png -quality 86 site/assets/img/card.jpg
```

Push to `main` and the `Deploy Artery site to GitHub Pages` workflow runs
`node site/build.mjs` and deploys `site/dist/` with `actions/deploy-pages`
(Pages → Source is set to **GitHub Actions**). All URLs are relative, so the
site works from any sub-path.

### Adding a framework module

1. Add an entry to `modules` in `site/sync-content.mjs` (folder, id, title,
   namespace, blurb), and its id to `FRAMEWORK`, `LIBRARIES` or, for a part of another, `PART_OF`.
2. Add its events to `site/content/events-catalog.json` and payload/snippet
   entries to `PAYLOADS` / `SNIPPETS` in `site/assets/site.js`.
3. Write `packages/artery-<id>/README.md` and run
   `node site/sync-content.mjs && node site/build.mjs`.

## Security note

Blood's `std.crypto` (and therefore `artery.hash`, `artery.encryption` and
`artery.crypto`) is **unaudited pre-alpha** software. Do not use it to protect
production secrets until both the language runtime's cryptography and these
modules have been independently reviewed.

## Where this came from

The modules implement the pure cores of the AdonisJS packages and the Agora
library family (`adonis`) in idiomatic Blood. The
mapping and porting playbook are in `PORTING.md`; provenance for each module
lives in its README. In the public docs they are presented as what they are
here: built-in Artery modules.

## License

MIT (see `LICENSE`). Site fonts are under the SIL Open Font License (see
`site/assets/fonts/`).
