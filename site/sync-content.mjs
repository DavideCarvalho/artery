#!/usr/bin/env node
// Vendors the Artery module READMEs into content/framework/modules/ and
// presents each one as a built-in module page.
// Usage: node sync-content.mjs   (from the repo root or from site/)
// The framework repo defaults to the parent directory of site/; override with
// FRAMEWORK_REPO.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const frameworkRepo = process.env.FRAMEWORK_REPO || resolve(root, '..')

const moduleDir = join(root, 'content', 'framework', 'modules')
mkdirSync(moduleDir, { recursive: true })

// ---- Built-in framework modules ----------------------------------------------
// The order in the docs is that of FRAMEWORK and LIBRARIES, below.
const modules = [
  // Server & storage
  { id: 'orm',       folder: 'artery-orm',             title: 'ORM',              ns: 'artery.orm',             blurb: 'Models, relations and pagination, on SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'mysql', folder: 'artery-mysql', title: 'MySQL and MariaDB', ns: 'artery.mysql', blurb: 'The driver, with a pool, for the ORM and the modules that keep data.' },
  { id: 'server',    folder: 'artery-server',          title: 'Server',           ns: 'artery.server',          blurb: 'Serve the router over HTTP, until asked to stop.' },
  { id: 'config-sql', folder: 'artery-config-sql',     title: 'Config in the database',    ns: 'artery.config.sql',      blurb: 'Config versions in a database, with secrets encrypted.' },
  { id: 'config-fleet', folder: 'artery-config-fleet', title: 'Config of several apps', ns: 'artery.config.fleet', blurb: 'Change a value in one app, and the others have it without a deploy.' },
  { id: 'config-ui', folder: 'artery-config-ui', title: 'Config dashboard', ns: 'artery.config.ui', blurb: 'Every value, who changed it, and the way back, at /telescope/config.' },
  { id: 'swap', folder: 'artery-swap', title: 'Move to another database', ns: 'artery.swap', blurb: 'Another database or Redis while the app runs, tried before it is used.' },
  { id: 'follow', folder: 'artery-follow', title: 'Following a central app', ns: 'artery.follow', blurb: 'How an app hears of a change, and catches up when it missed one.' },
  { id: 'durable-sql', folder: 'artery-durable-sql',   title: 'Durable in the database',   ns: 'artery.durable.sql',     blurb: 'Workflows that survive a crash, with API and workers apart.' },
  { id: 'durable-ui', folder: 'artery-durable-ui', title: 'Durable dashboard', ns: 'artery.durable.ui', blurb: 'Runs, their steps and schedules, on a page under Telescope.' },
  { id: 'durable-fleet', folder: 'artery-durable-fleet', title: 'Workflows of several apps', ns: 'artery.durable.fleet', blurb: 'Apps and workers without a database, and one dashboard for all.' },
  { id: 'payments-sql', folder: 'artery-payments-sql', title: 'Payments in the database',  ns: 'artery.payments.sql',    blurb: 'Charges and refunds that a crash neither repeats nor forgets.' },
  { id: 'authz-sql', folder: 'artery-authz-sql',       title: 'Authz in the database', ns: 'artery.authz.sql',       blurb: 'Roles and permissions in a database, checked with one query.' },
  { id: 'flags-sql', folder: 'artery-flags-sql',       title: 'Flags in the database',     ns: 'artery.flags.sql',       blurb: 'Every version of your flags, and who changed what.' },
  { id: 'flags-fleet', folder: 'artery-flags-fleet', title: 'Flags of several apps', ns: 'artery.flags.fleet', blurb: 'Turn a flag in one app, and it turns in the others.' },
  { id: 'flags-ui', folder: 'artery-flags-ui', title: 'Flags dashboard', ns: 'artery.flags.ui', blurb: 'Turn flags on and off and try a rule, at /telescope/flags.' },
  // Core
  { id: 'cli',       folder: 'artery-cli',             title: 'Command line',     ns: 'artery.cli',             blurb: 'Starts an app, runs it while you write, and changes its database.' },
  { id: 'testing', folder: 'artery-testing', title: 'Testing', ns: 'artery.testing', blurb: 'Ask a route and check the answer, in one line.' },
  { id: 'i18n', folder: 'artery-i18n', title: 'Translations', ns: 'artery.i18n', blurb: 'Pages, errors and e-mails in the language of who reads them.' },
  { id: 'deploy',    folder: 'artery-cli',             title: 'Deploy',           ns: 'artery.cli',             blurb: 'A server with HTTPS, backups, and updates that lose no request.', readme: 'DEPLOY.md' },
  { id: 'app',       folder: 'artery-app',             title: 'App',              ns: 'artery.app',             blurb: 'One configuration that makes the modules work together.' },
  { id: 'context',   folder: 'artery-context',         title: 'Context',          ns: 'artery.context',         blurb: 'Request-scoped values, baggage and W3C trace parents.' },
  { id: 'config',    folder: 'artery-config',          title: 'Config',           ns: 'artery.config',          blurb: 'Central configuration with masking, versioning and diffs.' },
  { id: 'flags',     folder: 'artery-flags',           title: 'Flags',            ns: 'artery.flags',           blurb: 'Feature flags, targeting rules, rollouts and evaluations.' },
  { id: 'authz',     folder: 'artery-authz',           title: 'Authz',    ns: 'artery.authz',           blurb: 'Roles, capabilities, policy evaluation and decision cache.' },
  { id: 'filter',    folder: 'artery-filter',          title: 'Filter',           ns: 'artery.filter',          blurb: 'Typed queries and list filters with pagination.' },
  // Resilience & state
  { id: 'cache',     folder: 'artery-cache',           title: 'Cache',            ns: 'artery.cache',           blurb: 'Tags, TTL and stampede-safe gets, in memory, your database or Redis.' },
  { id: 'lock',      folder: 'artery-lock',            title: 'Lock',             ns: 'artery.lock',            blurb: 'Named mutexes and leases with TTL and ownership tokens.' },
  { id: 'limiter',   folder: 'artery-limiter',         title: 'Rate limiter',     ns: 'artery.limiter',         blurb: 'Fixed-window limits, penalties and multi-limiters.' },
  { id: 'state', folder: 'artery-state', title: 'Shared state', ns: 'artery.state', blurb: 'Cache, limits, locks and sessions that every server shares.' },
  { id: 'state-redis', folder: 'artery-state-redis', title: 'Shared state in Redis', ns: 'artery.state.redis', blurb: 'The same cache, limits, locks and sessions, in Redis.' },
  { id: 'broadcast-redis', folder: 'artery-broadcast-redis', title: 'Real time in Redis', ns: 'artery.broadcast.redis', blurb: 'What one server publishes reaches the listeners of all.' },
  { id: 'redis', folder: 'artery-redis', title: 'Redis', ns: 'artery.redis', blurb: 'The connection the two above share, and what it never sends twice.' },
  { id: 'session',   folder: 'artery-session',         title: 'Session',          ns: 'artery.session',         blurb: 'Session store, rotation, flash data and cookie binding.' },
  { id: 'resilience',folder: 'artery-resilience',      title: 'Resilience',       ns: 'artery.resilience',      blurb: 'Retry with backoff, circuit breakers, timeouts and bulkheads.' },
  { id: 'queue', folder: 'artery-queue', title: 'Jobs', ns: 'artery.queue', blurb: 'Work done after the answer: jobs, retries and periodic work.' },
  { id: 'queue-sql', folder: 'artery-queue-sql', title: 'Jobs in the database', ns: 'artery.queue.sql', blurb: 'Jobs that wait in your database, and the workers that take them.' },
  { id: 'cron', folder: 'artery-cron', title: 'Cron', ns: 'artery.cron', blurb: 'When "0 8 * * mon-fri" comes next, in the time zone you say.' },
  { id: 'durable',   folder: 'artery-durable',         title: 'Durable',ns: 'artery.durable',         blurb: 'Replayable steps, signals, timers and scheduled runs.' },
  // Web
  { id: 'http',      folder: 'artery-http',            title: 'HTTP',             ns: 'artery.http',            blurb: 'Controllers, routes, requests and responses, and the server that answers.' },
  { id: 'client', folder: 'artery-client', title: 'HTTP client', ns: 'artery.client', blurb: 'Another service\'s API, declared like a controller.' },
  { id: 'client-sealed', folder: 'artery-client-sealed', title: 'Encrypted calls', ns: 'artery.client.sealed', blurb: 'What your apps say to each other, encrypted and signed.' },
  { id: 'client-sealed-fleet', folder: 'artery-client-sealed-fleet', title: 'Keys for sealed calls', ns: 'artery.client.sealed.fleet', blurb: 'A central app makes the keys and gives them out.' },
  { id: 'inertia',   folder: 'artery-inertia',         title: 'Inertia',          ns: 'artery.inertia',         blurb: 'Pages in React, Vue or Svelte, answered by a controller.' },
  { id: 'inertia-ssr', folder: 'artery-inertia-ssr', title: 'Server rendering', ns: 'artery.inertia.ssr', blurb: 'The first visit of a React, Vue or Svelte page, drawn on the server.' },
  { id: 'controller', folder: 'artery', title: 'Controller', ns: 'artery', blurb: 'Routes from a service, with inputs checked and docs written for you.' },
  { id: 'web', folder: 'artery-web', title: 'CORS and CSRF', ns: 'artery.web', blurb: 'Which other sites may read yours, and which may not touch it.' },
  { id: 'links', folder: 'artery-links', title: 'Signed links', ns: 'artery.links', blurb: 'Links that expire and cannot be changed, for a download or an e-mail.' },
  { id: 'validate', folder: 'artery', title: 'Validation', ns: 'artery', blurb: 'Rules on your structs. Every problem at once, and where it is.', readme: 'INPUT.md' },
  { id: 'openapi',   folder: 'artery-openapi',         title: 'OpenAPI',          ns: 'artery.openapi',         blurb: 'An OpenAPI 3.1 document, with Scalar, Swagger, Redoc or Elements.' },
  { id: 'graphql',   folder: 'artery-graphql',         title: 'GraphQL',          ns: 'artery.graphql',         blurb: 'A GraphQL API from your structs and services, without N+1.' },
  { id: 'api',       folder: 'artery-api',             title: 'Library API',      ns: 'artery.api',             blurb: 'The libraries in your REST and GraphQL API, from one declaration.' },
  // Security
  { id: 'login', folder: 'artery-login', title: 'AuthKit', ns: 'artery.login', blurb: 'Sign up, sign in, a second factor and API tokens, ready to use.' },
  { id: 'login-sql', folder: 'artery-login-sql', title: 'Login in the database', ns: 'artery.login.sql', blurb: 'Accounts and sessions in SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'login-oauth', folder: 'artery-login-oauth', title: 'Google and GitHub', ns: 'artery.login.oauth', blurb: 'Sign in with Google, GitHub or any OpenID Connect provider.' },
  { id: 'login-passkeys', folder: 'artery-login-passkeys', title: 'Passkeys', ns: 'artery.login.passkeys', blurb: 'Sign in with a fingerprint, a face or a device PIN.' },
  { id: 'teams', folder: 'artery-teams', title: 'Teams', ns: 'artery.teams', blurb: 'Roles, and invitations by e-mail that only the invited person can use.' },
  { id: 'teams-sql', folder: 'artery-teams-sql', title: 'Teams in the database', ns: 'artery.teams.sql', blurb: 'Who is in which team, in SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'hash',      folder: 'artery-hash',            title: 'Hash',             ns: 'artery.hash',            blurb: 'Password hashing, verification and rehash checks.' },
  { id: 'encryption',folder: 'artery-encryption',      title: 'Encryption',       ns: 'artery.encryption',      blurb: 'Authenticated encryption with key rotation.' },
  { id: 'crypto',    folder: 'artery-crypto',          title: 'Crypto',           ns: 'artery.crypto',          blurb: 'Versioned keys, encrypt/sign/HMAC, public keys and sealed envelopes.' },
  { id: 'crypto-sql', folder: 'artery-crypto-sql', title: 'Keys in the database', ns: 'artery.crypto.sql', blurb: 'Keys under a master key, in SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'crypto-ui', folder: 'artery-crypto-ui', title: 'Crypto dashboard', ns: 'artery.crypto.ui', blurb: 'Keys, versions and what was done, at /telescope/crypto.' },
  { id: 'crypto-fleet', folder: 'artery-crypto-fleet', title: 'Keys of several apps', ns: 'artery.crypto.fleet', blurb: 'A central app keeps the keys, or one dashboard shows them all.' },
  { id: 'authkit',   folder: 'artery-authkit',         title: 'Tokens and PKCE',  ns: 'artery.authkit',         blurb: 'Personal access tokens, PKCE, password policy and lockout.' },
  // Observability
  { id: 'events',    folder: 'artery-diagnostics',     title: 'Events & diagnostics', ns: 'artery.diagnostics',     blurb: 'The built-in event bus every module publishes to.' },
  { id: 'telescope', folder: 'artery-telescope',       title: 'Recording and alerts', ns: 'artery.telescope',       blurb: 'Entry store, sampling, redaction, fingerprints and alerts.' },
  { id: 'telescope-ui', folder: 'artery-telescope-ui', title: 'Telescope', ns: 'artery.telescope.ui', blurb: 'Telemetry: every request, its queries and what failed.' },
  { id: 'telescope-fleet', folder: 'artery-telescope-fleet', title: 'Several apps', ns: 'artery.telescope.fleet', blurb: 'One Telescope for all your apps.' },
  { id: 'apps', folder: 'artery-apps', title: 'Apps that call each other', ns: 'artery.apps', blurb: 'Who may call whom: keys, tokens and what each may do.' },
  { id: 'fleet', folder: 'artery-fleet', title: 'Share a library between apps', ns: 'artery.fleet', blurb: 'One app keeps your library for the others, or one shows it for all.' },
  { id: 'telescope-otlp', folder: 'artery-telescope-otlp', title: 'OpenTelemetry', ns: 'artery.telescope.otlp', blurb: 'Traces, metrics and logs in Grafana, Datadog or any collector.' },
  { id: 'telescope-server', folder: 'artery-telescope-server', title: 'Telescope server', ns: 'artery.telescope.server', blurb: 'Central ingest, app registry, querying and retention.' },
  // Product
  { id: 'payments',  folder: 'artery-payments',        title: 'Payments',         ns: 'artery.payments',        blurb: 'Customers, charges, subscriptions, invoices and webhooks, with Stripe.' },
  { id: 'payments-stripe', folder: 'artery-payments-stripe', title: 'Stripe',         ns: 'artery.payments.stripe', blurb: 'Stripe as the gateway: cards, refunds and webhooks.' },
  { id: 'mail', folder: 'artery-mail', title: 'Mail', ns: 'artery.mail', blurb: 'E-mails made of parts, with attachments, that look right in dark mode too.' },
  { id: 'mail-terminal', folder: 'artery-mail-terminal', title: 'Mail in the terminal', ns: 'artery.mail.terminal', blurb: 'Prints e-mails while you develop, with links you can open.' },
  { id: 'mail-preview', folder: 'artery-mail-preview', title: 'Mail preview', ns: 'artery.mail.preview', blurb: 'The e-mails your app sent, as they look, while you develop.' },
  { id: 'notify-sql', folder: 'artery-notify-sql', title: 'Notifications', ns: 'artery.notify.sql', blurb: 'A bell in the app and an e-mail, from one struct, without reloading.' },
  { id: 'notify', folder: 'artery-notify', title: 'What a notification says', ns: 'artery.notify', blurb: 'The words, the link, and what counts as the same burst.' },
  { id: 'mail-smtp', folder: 'artery-mail-smtp', title: 'Mail over SMTP', ns: 'artery.mail.smtp', blurb: 'Sends through any provider that speaks SMTP, always encrypted.' },
  { id: 'media',     folder: 'artery-media',           title: 'Media',            ns: 'artery.media',           blurb: 'Files people send: checked, and kept in a folder, S3 or Cloudflare R2.' },
  { id: 'media-folder', folder: 'artery-media-folder', title: 'Media in a folder', ns: 'artery.media.folder', blurb: 'Files on your server, private ones behind links that expire.' },
  { id: 'media-s3', folder: 'artery-media-s3', title: 'Media in S3', ns: 'artery.media.s3', blurb: 'Files in AWS S3, Cloudflare R2 or anything that speaks S3.' },
  { id: 'media-sql', folder: 'artery-media-sql', title: 'Media in the database', ns: 'artery.media.sql', blurb: 'Which file is whose, in SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'media-images', folder: 'artery-media-images', title: 'Thumbnails', ns: 'artery.media.images', blurb: 'The sizes of a picture, made in the background.' },
  { id: 'media-ui', folder: 'artery-media-ui', title: 'Media dashboard', ns: 'artery.media.ui', blurb: 'The files of an app, with previews, on a page under Telescope.' },
  { id: 'media-fleet', folder: 'artery-media-fleet', title: 'Files of several apps', ns: 'artery.media.fleet', blurb: 'A central app keeps the files, or one dashboard shows them all.' },
  { id: 'cms',       folder: 'artery-cms',             title: 'CMS',              ns: 'artery.cms',             blurb: 'Schema-first collections, drafts, localization and versions.' },
  // Realtime
  { id: 'broadcast', folder: 'artery-broadcast',       title: 'Broadcast',        ns: 'artery.broadcast',       blurb: 'Topics, who may listen, and replay for those who come back.' },
  { id: 'websocket', folder: 'artery-websocket',       title: 'WebSocket',        ns: 'artery.websocket',       blurb: 'Two-way sockets, checked before they open.' },
  { id: 'sse',       folder: 'artery-sse',             title: 'Server-sent events', ns: 'artery.sse',             blurb: 'One-way streams a browser reads with EventSource.' },
  { id: 'collaboration', folder: 'artery-collaboration', title: 'Collaboration',  ns: 'artery.collaboration',   blurb: 'Documents, access rules, versions, comments and presence.' },
  { id: 'yjs-server', folder: 'artery-yjs-server', title: 'Edit together', ns: 'artery.yjs.server', blurb: 'Several people in one document at once, with the client of Hocuspocus.' },
  { id: 'yjs-sql', folder: 'artery-yjs-sql', title: 'Those documents in the database', ns: 'artery.yjs.sql', blurb: 'Each change kept as it is made, and versions to go back to, in SQLite, PostgreSQL, MySQL or MariaDB.' },
  { id: 'yjs', folder: 'artery-yjs', title: 'Read a document', ns: 'artery.yjs', blurb: 'The text, the HTML and the JSON of what people wrote together, and the way back to a version.' },
  // Agent
  { id: 'mcp',       folder: 'artery-mcp',             title: 'MCP',              ns: 'artery.mcp',             blurb: 'Tools for agents, and a server that speaks the Model Context Protocol.' },
  { id: 'ai',        folder: 'artery-ai',              title: 'AI',               ns: 'artery.ai',              blurb: 'Text and values of your own type, from Claude, OpenAI or a local model.' },
  { id: 'ai-anthropic', folder: 'artery-ai-anthropic', title: 'Claude',           ns: 'artery.ai.anthropic',    blurb: 'Claude models: tools, structured answers, streams and caching.' },
  { id: 'ai-openai', folder: 'artery-ai-openai',       title: 'OpenAI',           ns: 'artery.ai.openai',       blurb: 'OpenAI models, and any server that speaks the same format.' },
  { id: 'agent',     folder: 'artery-agent',           title: 'Agent',            ns: 'artery.agent',           blurb: 'The agent loop, with budgets, approvals and guardrails.' },
  { id: 'chat',      folder: 'artery-chat',            title: 'Chat',             ns: 'artery.chat',            blurb: 'The server of useChat: streamed answers, and actions that ask first.' },
  { id: 'chat-sql',  folder: 'artery-chat-sql',        title: 'Chat in the database',      ns: 'artery.chat.sql',        blurb: 'Chats that outlive the app, in SQLite, PostgreSQL, MySQL or MariaDB.' },
  // Ops
  { id: 'sail',      folder: 'artery-sail',            title: 'Sail',             ns: 'artery.sail',            blurb: 'Local environment config, ports and compose generation.' },
]

// Artery is two things. The framework: what an app needs every day, told by what it does. And
// libraries with a name of their own, which also work alone in a project that has no Artery.
const LIBRARIES = {
  login: 'Accounts, passkeys, a second factor, API tokens and teams.',
  'telescope-ui': 'Telemetry: what each request did, on a page or in Grafana.',
  durable: 'Work of many steps, which goes on after a crash.',
  media: 'Uploads that resume, files in a folder or in S3, and thumbnails.',
  payments: 'Charges, refunds and subscriptions, with Stripe.',
  authz: 'Who may do what: roles, permissions and policies.',
  flags: 'A feature on for some people first, and then for all.',
  cms: 'Content with drafts, versions and languages.',
  collaboration: 'Several people in one document, with versions and comments.',
  ai: 'Claude, OpenAI or a local model: agents, MCP tools and chat.',
}
const FRAMEWORK = {
  Web: ['http', 'client', 'validate', 'links', 'inertia', 'session', 'openapi', 'graphql'],
  Data: ['orm', 'filter', 'cache', 'lock', 'limiter'],
  'Work in the background': ['queue', 'cron', 'resilience'],
  'Talking to people': ['mail', 'notify-sql', 'i18n', 'broadcast', 'websocket', 'sse'],
  Secrets: ['hash', 'encryption', 'config'],
  Tools: ['cli', 'testing', 'events'],
}
// The rest are parts of one of those: where it keeps its data, a provider it speaks to, or what it
// is made of. Each has its page, under the whole.
const PART_OF = {
  'inertia-ssr': 'inertia', yjs: 'collaboration', 'yjs-server': 'collaboration', 'yjs-sql': 'collaboration', mysql: 'orm', swap: 'orm', 'config-sql': 'config', 'config-fleet': 'config', 'config-ui': 'config', follow: 'config', 'flags-fleet': 'flags', 'flags-ui': 'flags', 'client-sealed-fleet': 'client', 'durable-sql': 'durable', 'durable-ui': 'durable', 'durable-fleet': 'durable', 'payments-sql': 'payments', 'payments-stripe': 'payments',
  'authz-sql': 'authz', 'flags-sql': 'flags', 'queue-sql': 'queue', notify: 'notify-sql',
  controller: 'http', server: 'http', web: 'http', api: 'http',
  'login-passkeys': 'login', 'login-oauth': 'login', teams: 'login', 'teams-sql': 'login', 'login-sql': 'login', authkit: 'login',
  fleet: 'client', 'client-sealed': 'client', 'telescope-fleet': 'telescope-ui', apps: 'telescope-ui', 'telescope-otlp': 'telescope-ui', telescope: 'telescope-ui', 'telescope-server': 'telescope-ui', context: 'events',
  'media-images': 'media', 'media-ui': 'media', 'media-fleet': 'media', 'media-folder': 'media', 'media-s3': 'media', 'media-sql': 'media',
  state: 'cache', 'state-redis': 'cache', redis: 'cache', 'broadcast-redis': 'broadcast', crypto: 'encryption', 'crypto-sql': 'encryption', 'crypto-ui': 'encryption', 'crypto-fleet': 'encryption',
  'mail-smtp': 'mail', 'mail-terminal': 'mail', 'mail-preview': 'mail',
  agent: 'ai', mcp: 'ai', chat: 'ai', 'chat-sql': 'ai', 'ai-anthropic': 'ai', 'ai-openai': 'ai',
  app: 'cli', deploy: 'cli', sail: 'cli',
}
const byId = new Map(modules.map((m) => [m.id, m]))
const known = (id) => byId.get(id) ?? (() => { throw new Error(`no module ${id}`) })()
const inOrder = []
for (const [group, ids] of [...Object.entries(FRAMEWORK), ['Libraries', Object.keys(LIBRARIES)]]) {
  for (const id of ids) {
    const parts = Object.keys(PART_OF).filter((part) => PART_OF[part] === id).map(known)
    inOrder.push(Object.assign(known(id), { group }, LIBRARIES[id] ? { library: true, blurb: LIBRARIES[id] } : {}), ...parts.map((m) => Object.assign(m, { group, of: id })))
  }
}
if (new Set(inOrder).size !== modules.length || inOrder.length !== modules.length) throw new Error('a module is in no group, or in two: ' + modules.filter((m) => !inOrder.includes(m)).map((m) => m.id))
modules.splice(0, modules.length, ...inOrder)

// ---------------------------------------------------------------------------
// Docs presentation: every module page reads as a built-in Artery module.
// The READMEs in the workspace keep the full port provenance; the public docs
// page drops the "port of X" preface and keeps the substance (API, behaviour,
// design notes, deliberate omissions, tests).
// ---------------------------------------------------------------------------
function presentAsBuiltIn(body, m) {
  const firstH2 = body.search(/^##\s+/m)
  const preface = firstH2 === -1 ? body : body.slice(0, firstH2)
  let rest = firstH2 === -1 ? '' : body.slice(firstH2)

  // Keep any blockquote callouts from the preface (for example the crypto warning).
  const callouts = preface
    .split('\n')
    .filter((line) => line.startsWith('>'))
    .join('\n')
    .trim()

  const pkgDir = join(frameworkRepo, 'packages', m.folder)
  let layout = 'The module lives in the `' + m.folder + '` package of the Artery source tree.'
  if (existsSync(pkgDir)) {
    const files = readdirSync(pkgDir)
      .filter((f) => f.endsWith('.blood') && f !== 'package.blood')
      .sort()
    const tests = files.filter((f) => f.includes('test'))
    const impl = files.filter((f) => !f.includes('test'))
    if (impl.length || tests.length) {
      const parts = []
      if (impl.length) parts.push('implementation in ' + impl.map((f) => '`' + f + '`').join(', '))
      if (tests.length) parts.push('tests in ' + tests.map((f) => '`' + f + '`').join(', '))
      layout = 'Package `' + m.folder + '` (' + parts.join('; ') + ').'
    }
  }

  // The page header (title, blurb, namespace, package) is rendered by build.mjs
  // from index.json, so only real callouts survive from the preface.
  // The first thing a README shows is often the code somebody came for: keep it, without the
  // sentences about where the module was ported from.
  const lead = preface
    .split(/(```[\s\S]*?```)/)
    .map((part) => (part.startsWith('```') ? part : part.split(/\n{2,}/).map((block) => (block.startsWith('|') ? block : block
      .split(/(?<=[.!?])\s+(?=[A-Z`[])/)
      .filter((sentence) => !/\bport(?:ed)?\s(?:of|from)\b/i.test(sentence))
      .join(' '))).join('\n\n')))
    .join('')
    .trim()
  const shows = /```|^\|/m.test(lead)
  const intro = shows ? lead + '\n' : callouts ? callouts + '\n' : ''

  const renames = [
    [/^##\s+(Source|Files|Package)\b.*$/i, '## Module layout'],
    [/^##\s+(Ported API|What was ported|TypeScript → Blood API|Public API \(condensed signatures\)|API overview|Public API summary)\s*$/i, '## Public API'],
    [/^##\s+(Behaviour notes|Behaviour|Semantics|Behaviour and semantics)\s*$/i, '## Behaviour'],
    [/^##\s+(Design notes|Design choices.*|Behaviour notes and deviations.*|Behavior notes|Notable behaviours)\s*$/i, '## Design choices'],
    [/^##\s+.*omission.*$/i, '## Deliberately left out'],
    [/^##\s+.*\bomitted\b.*$/i, '## Deliberately left out'],
    [/^##\s+(Left out.*|Out of scope.*)\s*$/i, '## Deliberately left out'],
    [/^##\s+Primitives ported\s*$/i, "## What's inside"],
    [/^##\s+(Tests|Testing|Quick test commands|Test coverage|Verification)\s*$/i, '## Tests'],
  ]

  const lines = rest.split('\n')
  const out = [intro]
  let skippingLayout = false
  for (const line of lines) {
    const isH2 = /^##\s+/.test(line)
    if (skippingLayout) {
      if (isH2) skippingLayout = false
      else continue
    }
    if (isH2) {
      let renamed = line.trim()
      let isLayout = false
      for (const [re, to] of renames) {
        if (re.test(line.trim())) {
          renamed = to
          if (to === '## Module layout') isLayout = true
          break
        }
      }
      out.push(renamed)
      if (isLayout) {
        out.pop()
        skippingLayout = true
      }
      continue
    }
    out.push(line)
  }
  // File layout is reference trivia: it closes the page instead of opening it.
  out.push('', '## Module layout', '', layout, '')
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

const index = []
for (const m of modules) {
  const readme = join(frameworkRepo, 'packages', m.folder, m.readme ?? 'README.md')
  if (!existsSync(readme)) { console.warn('missing module README:', m.folder); continue }
  const md = readFileSync(readme, 'utf8')
  let body = md.replace(/\r\n/g, '\n')
  // Strip the package title; the docs page provides its own header.
  const titleMatch = body.match(/^#\s+(.+)\n/)
  if (titleMatch) body = body.replace(/^#\s+.+\n/, '')
  body = presentAsBuiltIn(body, m)
  // Rewrite local absolute source paths to plain code text.
  body = body.replace(/`\/home\/dudousxd\/personal\/oss\/adonis\/([^`]+)`/g, '`$1`')
  body = body.replace(/`\/home\/dudousxd\/personal\/oss\/adonis-blood\/([^`]+)`/g, '`$1`')
  const out = join(moduleDir, `${m.id}.md`)
  writeFileSync(out, body)
  index.push({ id: m.id, title: m.title, group: m.group, ns: m.ns, folder: m.folder, blurb: m.blurb, ...(m.of ? { of: m.of } : {}), ...(m.library ? { library: true } : {}) })
}
writeFileSync(join(moduleDir, 'index.json'), JSON.stringify(index, null, 2) + '\n')
console.log(`synced ${index.length} built-in modules -> ${resolve(moduleDir)}`)
