// What a search result says of each page: its title, without "| Artery", and its description.
// In the words people search with. `build.mjs` stops when one is missing, repeated or too long.
export const SEO = {
  start: ['Getting started with Artery, the Blood framework', 'Install Artery and start a Blood web app with login, background jobs and a dashboard. Add a model with its routes, change a table, and deploy it.'],
  framework: ['What is Artery? The web framework for Blood', 'How Artery, the web framework for the Blood programming language, fits together: what is built in, its ten libraries, and the configuration that links them.'],
  events: ['Event bus for Blood: channels, handlers, spans', 'Listen to everything your Blood app does: typed event handlers, subscriptions, spans, recording and replay, and the list of events of every module.'],
  modules: ['Everything in Artery: modules and libraries', 'Every module of the Artery framework for Blood: ORM, login, jobs, mail, cache, GraphQL, feature flags, workflows, payments, AI and more.'],
  // Web
  'modules/http': ['HTTP router and controllers for Blood', 'Routes, requests, responses, cookies, uploads and middleware for web apps in Blood. Write a controller, and the compiler checks what goes in and out.'],
  'modules/controller': ['Controllers for Blood, with validated inputs', 'Turn a Blood service into routes. The path, query, body and files arrive checked, errors become HTTP answers, and the API docs are written for you.'],
  'modules/server': ['HTTP server for Blood, with many threads', 'Serve a Blood app over HTTP with many threads, static files, WebSocket and server-sent events. It stops cleanly and can change database while it runs.'],
  'modules/web': ['CORS, CSRF and security headers for Blood', 'Say which sites may read your API, stop forged form posts, and send the security headers browsers look for. Middleware for web apps written in Blood.'],
  'modules/api': ['REST and GraphQL API for Artery modules', 'List payments, flags, workflows and more through your own REST and GraphQL API, from one declaration and with the permissions of your app.'],
  'modules/client': ['HTTP client for Blood, with declared APIs', 'Declare another service the way you declare a controller, like Feign in Spring. Retries, timeouts and a circuit breaker built in, and tests with no network.'],
  'modules/client-sealed': ['Encrypted calls between Blood services', 'Encrypt and sign the calls your services make to each other, so that a proxy in between reads nothing and the service that is called knows who called.'],
  'modules/client-sealed-fleet': ['Key distribution between Blood services', 'A central app makes the encryption keys for calls between your services, gives them out and rotates them in steps, without a restart or a failed call.'],
  'modules/fleet': ['Control plane and federated modules in Blood', 'Have one app keep a library for all the others, or one dashboard look after them all. How standalone, control plane and federated work in Artery.'],
  'modules/validate': ['Input validation for Blood structs', 'Put rules on the fields of a struct: e-mail, length, range, one of a list. A bad request is answered with every problem at once, and where each one is.'],
  'modules/links': ['Signed URLs that expire, for Blood', 'Make a link that cannot be changed and stops working when you say, for a private download, an e-mail confirmation or an unsubscribe page.'],
  'modules/inertia': ['Inertia.js for Blood: React, Vue and Svelte', 'Build pages in React, Vue or Svelte and answer them from a Blood controller, with no API in between. Vite, partial reloads, form errors and flash messages.'],
  'modules/inertia-ssr': ['Server-side rendering (SSR) for Blood', 'Draw the first visit of a React, Vue or Svelte page on the server, so that it shows sooner and search engines read it. If Node is down, the browser draws it.'],
  'modules/session': ['Sessions and cookies for Blood web apps', 'Keep who is signed in and what is in the cart between requests. Session ids that change at sign in, flash messages, and stores in memory, SQL or Redis.'],
  'modules/openapi': ['OpenAPI docs for Blood: Swagger and Scalar', 'Get an OpenAPI 3.1 document from your controllers, and a page to read and try it with Scalar, Swagger UI, Redoc or Elements. Nothing to write twice.'],
  'modules/graphql': ['GraphQL server for Blood, without N+1', 'Make a GraphQL API from the structs and services you have. Data loaders, subscriptions, connections, and limits on how deep and costly a query may be.'],
  // Data
  'modules/orm': ['ORM for Blood: SQLite, PostgreSQL and MySQL', 'Turn a struct into a model. Typed queries, relations without N+1, migrations, full-text search, soft deletes, hooks and pagination, checked by the compiler.'],
  'modules/mysql': ['MySQL and MariaDB driver for Blood', 'A MySQL and MariaDB driver written in Blood: TLS, prepared statements, transactions and a connection pool. The ORM and every module that keeps data use it.'],
  'modules/swap': ['Change database with no restart, in Blood', 'Move a running Blood app to another database or another Redis, even from SQLite to PostgreSQL. The new one is tried first, and no request is lost.'],
  'modules/filter': ['Filters, search and pagination for Blood', 'Let a list be filtered, sorted and paged from the address, with only the fields you allow. Typed queries that are checked before they reach the database.'],
  'modules/cache': ['Cache for Blood, with tags and expiry', 'Keep what is slow to make. Time limits, tags to forget many keys at once, and one computation when a hundred requests ask for the same missing value.'],
  'modules/state': ['Cache, rate limits and sessions in SQL', 'Share the cache, rate limits, locks and sessions between servers, in the SQLite, PostgreSQL or MySQL database your Blood app has already.'],
  'modules/state-redis': ['Redis cache, sessions and locks for Blood', 'Keep the cache, rate limits, locks and sessions of a Blood app in Redis, so that every server sees the same. Your code does not change.'],
  'modules/redis': ['Redis connection for Blood', 'A Redis connection for each thread that comes back by itself, and that never sends a command twice when it could count twice. Used by the cache and real time.'],
  'modules/lock': ['Locks and leases for Blood', 'Make sure that only one request or one server does a thing at a time. Named locks that expire by themselves, with a token that proves who holds them.'],
  'modules/limiter': ['Rate limiting for Blood', 'Allow so many requests or sign-in attempts in a minute, for each person or address, and block who goes over. In memory, in your database or in Redis.'],
  // Background
  'modules/queue': ['Background jobs for Blood', 'Do the slow work after the answer: send the e-mail, resize the picture, close the month. Typed jobs with retries, delays and work that repeats.'],
  'modules/queue-sql': ['Job queue in PostgreSQL, SQLite or MySQL', 'A job queue in the database you have already. Workers in threads or processes of their own, retries with a pause, cron schedules, and no job lost in a crash.'],
  'modules/cron': ['Cron expressions and time zones for Blood', 'Find when a cron expression such as "0 8 * * mon-fri" is next due, in the time zone you say. Background jobs and workflows use it for their schedules.'],
  'modules/resilience': ['Retry and circuit breaker for Blood', 'Keep going when another service does not: retry with backoff, circuit breakers, timeouts, bulkheads and fallbacks, around any Blood function.'],
  // Talking to people
  'modules/mail': ['Send e-mail from Blood, with templates', 'Write an e-mail as parts: a title, text, a button, a table. It comes out as HTML and plain text that look right in every reader, in dark mode too.'],
  'modules/mail-smtp': ['SMTP client for Blood', 'Send the e-mails of a Blood app through any provider that speaks SMTP, always over TLS. An error says whether it was sent, so you know if a retry is safe.'],
  'modules/mail-terminal': ['See e-mails in the terminal while you code', 'Print the e-mails a Blood app would send in the terminal while you develop, with links you can open, so that nothing reaches a real person by mistake.'],
  'modules/mail-preview': ['E-mail preview while you develop in Blood', 'Open a page with every e-mail your app sent while you develop, as the person who gets it would see it. No mail account and no other program needed.'],
  'modules/notify-sql': ['In-app notifications for Blood', 'Show a bell with what is new and send an e-mail too, from one struct. Read and unread, live without reloading, and each person says what comes by e-mail.'],
  'modules/notify': ['Write a notification once, for bell and mail', 'Say in one Blood struct what a notification tells: its words, its link and what counts as the same burst. The app and the e-mail both read it.'],
  'modules/i18n': ['Translations (i18n) for Blood apps', 'Show pages, form errors and e-mails in the language of who reads them. Plurals, dates, numbers and money, with a check for texts that were not translated.'],
  'modules/broadcast': ['Real-time topics and channels for Blood', 'Publish once and reach every browser that listens. Topics with permissions, and a replay of what was missed for those whose connection dropped.'],
  'modules/broadcast-redis': ['Real time across servers with Redis', 'With more than one server, what one publishes reaches the listeners of all. Redis carries the messages, and a listener that comes back misses none.'],
  'modules/websocket': ['WebSocket server for Blood', 'Open two-way connections with the browser from a Blood app. Each one is checked before it opens, listens only to what it may, and has limits against slow peers.'],
  'modules/sse': ['Server-sent events (SSE) for Blood', 'Stream updates to the browser over plain HTTP with EventSource. Reconnection and the events that were missed are handled, and no library is needed.'],
  // Secrets
  'modules/hash': ['Password hashing for Blood: Argon2 and scrypt', 'Store passwords with Argon2id or scrypt, verify them, and know when an old hash should be made again with stronger settings. For apps written in Blood.'],
  'modules/encryption': ['Encryption for Blood: AES-GCM and ChaCha20', 'Encrypt a value with one key and know if anybody changed it. AES-256-GCM and ChaCha20-Poly1305, with a purpose for each text and key rotation.'],
  'modules/crypto': ['Key management for Blood', 'Encrypt and sign with keys that have versions: rotate one and the old texts still open. Public keys, sealed envelopes, and a record of each use.'],
  'modules/crypto-sql': ['Encryption keys in your database, for Blood', 'Keep encryption keys in SQLite, PostgreSQL or MySQL, each under a master key that is not there. Delete the key of a customer, and their data is gone.'],
  'modules/crypto-ui': ['Encryption key dashboard for Blood', 'See your encryption keys, their versions and who used them on one page. Rotate a key, refuse its old versions or delete it, without a deploy.'],
  'modules/crypto-fleet': ['One key service for several Blood apps', 'Let a central app keep the encryption keys of the others, so that no key leaves it, or look after the keys of every app from one dashboard.'],
  'modules/config': ['Configuration with versions, for Blood', 'Keep the settings of an app with versions, differences between them and secrets that are never shown. Read a value where you use it, with a fallback.'],
  'modules/config-sql': ['App settings in the database, for Blood', 'Keep every version of the settings of your app in SQLite, PostgreSQL or MySQL, with secrets encrypted. Go back to any version, and see who changed what.'],
  'modules/config-fleet': ['Live configuration for several Blood apps', 'Change a setting in one app and the others use it in the next request, with no deploy and no restart. They keep working when the central app is down.'],
  'modules/config-ui': ['Configuration dashboard for Blood apps', 'Change the settings of a running app on a web page: every value, who changed it and when, and the way back to an older version. Secrets stay hidden.'],
  'modules/follow': ['Push and pull updates between Blood apps', 'How an app hears of a change in a central one at once, over a stream it keeps open, and still catches up by itself when it missed something.'],
  // Tools
  'modules/cli': ['The artery command: new Blood apps and models', 'Start a Blood app with one command, run it with reload, and make models, controllers and migrations. With SQLite, PostgreSQL or MySQL, and React, Vue or Svelte.'],
  'modules/app': ['Link the modules of a Blood app', 'One configuration that has the modules of Artery work together: agents that follow permissions, payments that retry safely, and all of it in the dashboard.'],
  'modules/deploy': ['Deploy a Blood app: Docker, HTTPS, backups', 'Put an app written in Blood on a server of your own, with Docker or systemd, HTTPS by Caddy, database backups, and updates that lose no request.'],
  'modules/sail': ['Docker Compose for local Blood development', 'Set up the database, Redis, mail and storage your app needs on your machine: a catalog of services, their ports and settings, and the compose file made for you.'],
  'modules/testing': ['Test routes of a Blood app in one line', 'Ask a route and check the status, the JSON and the errors in one line, signed in as anybody, without opening a port, on the database the test gives.'],
  'modules/context': ['Request context and trace ids for Blood', 'Carry the user, the tenant and the trace of a request through your code without passing them along. Reads and writes the W3C traceparent header.'],
  // Login
  'modules/login': ['Login and authentication for Blood', 'Sign up, sign in, password reset, two-factor codes, passkeys and API tokens for a Blood app, with the e-mails they send and limits against guessing.'],
  'modules/login-passkeys': ['Passkeys (WebAuthn) for Blood', 'Let people sign in with a fingerprint, their face or the PIN of the device, and no password. WebAuthn checked on the server, in Blood.'],
  'modules/login-oauth': ['Sign in with Google and GitHub, in Blood', 'Add "Sign in with Google" or GitHub to a Blood app, or any OpenID Connect provider. Accounts are linked by a confirmed e-mail, and never by accident.'],
  'modules/teams': ['Teams, roles and invitations for Blood', 'Let people work in teams, each with a role. Invite somebody by e-mail with a link that only that person can use, and change or remove a member.'],
  'modules/teams-sql': ['Team membership in the database, for Blood', 'Keep teams, members and invitations in SQLite, PostgreSQL or MySQL. A team is never left without an owner, even when two people leave at once.'],
  'modules/login-sql': ['User accounts in the database, for Blood', 'Keep accounts, sessions, second factors and API tokens in SQLite, PostgreSQL or MySQL. Passwords and tokens are hashed, and other secrets encrypted.'],
  'modules/authkit': ['API tokens, PKCE and password rules in Blood', 'The parts to build a sign in of your own: personal access tokens with abilities, PKCE for OAuth, rules for passwords, and a pause after wrong attempts.'],
  'modules/events': ['Diagnostics and events for Blood libraries', 'Publish an event from any Blood code and listen to it elsewhere, with a name, a time and typed fields. It costs almost nothing when nobody listens.'],
  // Observability
  'modules/telescope-ui': ['Telescope: request and query dashboard, Blood', 'See what each request of your Blood app did: its queries, events, jobs and errors, on a page inside the app. Passwords and query values are not kept.'],
  'modules/telescope-fleet': ['One monitoring dashboard for all your apps', 'Follow a request through several Blood apps in one Telescope, with a central app that gets it all, or with each one keeping what is its own.'],
  'modules/apps': ['Service-to-service authentication in Blood', 'Say which app may call which, and for what. Each has a token of its own, checked in constant time, that you can change without stopping the others.'],
  'modules/telescope-otlp': ['OpenTelemetry for Blood: Grafana, Datadog', 'Send the traces, metrics and logs of a Blood app to Grafana, Datadog, Honeycomb or any OpenTelemetry collector, with the settings OpenTelemetry already uses.'],
  'modules/telescope': ['Record requests, errors and alerts in Blood', 'Keep what happens in an app as entries: which to sample, what to hide, errors grouped by their cause, and an alert when there are too many.'],
  'modules/telescope-server': ['Central telemetry server in Blood', 'Take in what many apps recorded, without counting anything twice, search it, put a trace together again, and forget it after the days you say.'],
  // Libraries
  'modules/durable': ['Durable workflows for Blood', 'Write a process of many steps, such as an approval that takes days, as one function. After a crash or a deploy it goes on from the last step done.'],
  'modules/durable-sql': ['Durable workflows in PostgreSQL or SQLite', 'Keep workflows in SQLite, PostgreSQL or MySQL. Kill the process, and another goes on from the last step. The API and the workers can be apart.'],
  'modules/durable-ui': ['Workflow dashboard for Blood', 'See each workflow of your app and the step it is at, what failed and why. Cancel one, try it again or start a schedule now, from a page in the app.'],
  'modules/durable-fleet': ['Workflows across several Blood apps', 'One app keeps the workflows of all the others, whose workers then need no database. Or each keeps its own, and one dashboard shows them all.'],
  'modules/media': ['File uploads for Blood: local disk or S3', 'Take files from people and keep them on disk or in S3. Uploads that resume, checks of the real type, private files, and thumbnails made in the background.'],
  'modules/media-images': ['Image thumbnails and resizing for Blood', 'Make smaller sizes of each picture people send, in the background. JPEG, PNG and WebP are read and resized in Blood, with no other program installed.'],
  'modules/media-ui': ['File manager dashboard for Blood apps', 'See the files people sent to your app, with previews, who owns each and how large it is. Look for one, or delete it, on a page inside the app.'],
  'modules/media-fleet': ['Shared file storage for several Blood apps', 'Let a central app keep the files of all the others, or look at the files of each from one dashboard. The controllers stay as they are.'],
  'modules/media-folder': ['Store uploads in a folder, with private links', 'Keep uploads in a folder of your server. Public files have an address, private ones a link that expires, and Caddy or nginx can send them.'],
  'modules/media-s3': ['S3 and Cloudflare R2 storage for Blood', 'Keep uploads in AWS S3, Cloudflare R2 or any S3 storage. Large files go in parts and resume where they stopped. Private ones get a link that expires.'],
  'modules/media-sql': ['Track uploaded files in the database, Blood', 'Know which file belongs to which record, who sent it and what sizes it has, in SQLite, PostgreSQL or MySQL. Files nobody uses are cleaned up.'],
  'modules/payments': ['Payments and subscriptions for Blood', 'Charge a card, give the money back and renew subscriptions, with one interface for any gateway. A repeated request never charges the customer twice.'],
  'modules/payments-sql': ['Payment records that survive a crash, Blood', 'Keep charges, refunds and subscriptions in SQLite, PostgreSQL or MySQL. When the process dies in the middle, nobody is charged twice or forgotten.'],
  'modules/payments-stripe': ['Stripe for Blood: cards, refunds, webhooks', 'Use Stripe from a Blood app: payments, refunds, subscriptions and webhooks whose signature is checked. Tested against a stand-in, not yet a live account.'],
  'modules/authz': ['Roles and permissions (RBAC) for Blood', 'Say who may do what with roles, permissions and policies, and ask with one line in a controller. A person can have a role in one team and not in another.'],
  'modules/authz-sql': ['Roles and permissions in the database, Blood', 'Keep roles and permissions in SQLite, PostgreSQL or MySQL, and check any of them with one query. When you take one away, it counts from the next check.'],
  'modules/flags': ['Feature flags for Blood', 'Turn a feature on for some people first: one plan, one country or 20% of everyone. The same person always gets the same answer, on every server.'],
  'modules/flags-fleet': ['Live feature flags for several Blood apps', 'Turn a feature flag on in one app and it is on in the others, in the next request and with no deploy. They keep the last rules when it is down.'],
  'modules/flags-ui': ['Feature flag dashboard for Blood apps', 'Turn features on and off on a web page, roll one out to 20% of the people or to one plan, and try what somebody would get before you save.'],
  'modules/flags-sql': ['Feature flags in the database, for Blood', 'Keep every version of your feature flags in SQLite, PostgreSQL or MySQL, with who changed what. Go back to any version when a rollout goes wrong.'],
  'modules/cms': ['Headless CMS for Blood', 'Describe your content in Blood and get drafts, versions, translations and publishing. The site reads what is published, and editors see what comes next.'],
  'modules/collaboration': ['Collaborative documents for Blood', 'Let several people work on one document: who is there, versions to go back to, comments with replies, and a save that is refused when somebody was faster.'],
  'modules/yjs-server': ['Yjs and Hocuspocus server for Blood', 'Let several people edit one document at once, as in Google Docs. Works with the Hocuspocus client, and so with Tiptap, Lexical, CodeMirror and Monaco.'],
  'modules/yjs-sql': ['Store Yjs documents in PostgreSQL or SQLite', 'Keep the documents people edit together, and versions to go back to, in SQLite, PostgreSQL, MySQL or MariaDB. Each change is saved before others see it.'],
  'modules/yjs': ['Read Yjs documents in Blood, with no JavaScript', 'Read the text, HTML and JSON of a Yjs document on the server, and take it back to an earlier version. Compared with the official Yjs on random documents.'],
  'modules/ai': ['AI for Blood: Claude, OpenAI and local models', 'Ask a language model from Blood and get text, a stream or a typed struct back. The same code with Claude, OpenAI or a model on your own machine.'],
  'modules/agent': ['AI agents for Blood, with tools and limits', 'Let a model use the functions of your app to finish a task. A budget it cannot pass, actions that wait for a person, and checks on what goes in and out.'],
  'modules/mcp': ['MCP server for Blood', 'Offer the functions of your Blood app as tools to any AI client that speaks the Model Context Protocol. Their inputs are described from your structs.'],
  'modules/chat': ['AI chat backend for Blood, for useChat', 'The server side of an AI chat, made for useChat of the Vercel AI SDK: answers that stream, tools it can call, and actions that ask the person first.'],
  'modules/chat-sql': ['AI chat history in the database, for Blood', 'Keep AI conversations in SQLite, PostgreSQL or MySQL, each one for its owner alone. They are still there after the app is started again.'],
  'modules/ai-anthropic': ['Claude API client for Blood', 'Use the Claude models of Anthropic from Blood: tools, structured answers, streaming, thinking and prompt caching, with retries when it is busy.'],
  'modules/ai-openai': ['OpenAI API client for Blood', 'Use OpenAI models from Blood, or any server that speaks the same format, such as one on your own machine. Tools, structured answers and streaming.'],
}

/** What is wrong with the texts, for the slugs of the site. */
export function seoProblems(slugs) {
  const out = []
  const seen = new Map()
  for (const slug of slugs) {
    const found = SEO[slug]
    if (!found) { out.push(`${slug} has no text for search: add it to site/seo.mjs`); continue }
    const [title, description] = found
    if (title.length > 51) out.push(`${slug}: the title has ${title.length} letters, 51 at most`)
    if (description.length < 110 || description.length > 160) out.push(`${slug}: the description has ${description.length} letters, from 110 to 160`)
    for (const text of found) {
      if (seen.has(text)) out.push(`${slug} says the same as ${seen.get(text)}`)
      seen.set(text, slug)
    }
  }
  for (const slug of Object.keys(SEO)) if (!slugs.includes(slug)) out.push(`${slug} is in site/seo.mjs and has no page`)
  return out
}
