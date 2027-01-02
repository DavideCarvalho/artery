// The landing page. `tour` holds real code from examples/tour and the events
// that running it produced (see sync-tour.mjs).
const GET = 'curl -fsSL https://davidecarvalho.github.io/artery/install.sh | sh'
const NEW = 'artery new shop && cd shop && artery dev'
const SESSION = `artery new shop
cd shop && artery dev
# app        http://localhost:3333
# api docs   http://localhost:3333/docs
# telescope  http://localhost:3333/telescope
# e-mails    http://localhost:3333/telescope/mail

artery make:crud Post title:str body:str published:bool
# updated migrations.blood
# updated routes.blood
# created models/post.blood
# created controllers/posts.blood
# created posts_tests.blood

artery make:migration add_slug_to_posts slug:str
artery db:migrate
# ran 7 add_slug_to_posts

artery make:notification CommentAdded post_id:i64 author:str
# the bell, the e-mail and the job

artery make:teams
# teams, roles and invitations by e-mail

artery make:documents
# documents people write in together, with Tiptap

artery make:graphql Post
# /graphql, which tells open pages what changed

artery make:client Billing https://billing.example.com
# another service's API, to call from a controller

artery make:command close_month month:str
artery run close-month 2026-12

artery new shop --postgres      # or --mysql
artery new shop --redis         # for more than one server
artery new shop --inertia react`
const INSTALL = 'curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh'

// What an app needs, and the modules that are the answer.
// Code in one block, or in one tab for each part of it.
function codeTabs(id, code, codeBlock, esc) {
  if (typeof code === 'string') return codeBlock(code, 'blood')
  // The controller is what people came to read; the rest is a tab away.
  const open = Math.max(0, code.findIndex((c) => c.tab === 'Controller'))
  const tabs = code.map((c, i) => `<button type="button" role="tab" id="${id}-tab-${i}" aria-controls="${id}-code-${i}" aria-selected="${i === open}"${i === open ? '' : ' tabindex="-1"'}>${esc(c.tab)}</button>`).join('')
  const panels = code.map((c, i) => `<div role="tabpanel" id="${id}-code-${i}" aria-labelledby="${id}-tab-${i}"${i === open ? '' : ' hidden'}>${codeBlock(c.code, c.lang ?? 'blood')}</div>`).join('')
  return `<div class="code-tabs"><div class="code-tabs-list" role="tablist" aria-label="Parts of the code" data-tabs>${tabs}</div>${panels}</div>`
}

const NEEDS = [
  ['Routes and controllers', ['http', 'validate']],
  ['Pages in React, Vue or Svelte', ['inertia', 'session']],
  ['An API with docs', ['openapi', 'graphql', 'filter']],
  ['A database', ['orm']],
  ['Work in the background', ['queue', 'cron', 'resilience']],
  ['Speed', ['cache', 'limiter', 'lock']],
  ['E-mail and notifications', ['mail', 'notify-sql']],
  ['Real time', ['broadcast', 'websocket', 'sse']],
  ['Your reader\'s language', ['i18n']],
  ['Passwords and secrets', ['hash', 'encryption', 'config']],
  ['Other services', ['client', 'links']],
  ['Tools', ['cli', 'testing', 'events']],
]

export function landingBody({ SITE, modules, tour, video, esc, codeBlock }) {
  // The framework is told by what it does, and the libraries by their names.
  const libraries = modules.filter((m) => m.library)
  const does = modules.filter((m) => !m.of && !m.library)
  const tabs = tour.stops
    .map((s, i) => `<button type="button" role="tab" id="tab-${s.id}" aria-controls="stop-${s.id}" aria-selected="${i === 0}"${i === 0 ? '' : ' tabindex="-1"'}>${esc(s.title)}</button>`)
    .join('')

  const eventLine = (e, i) => `<li style="--i:${i}"><time>${e.ts} ms</time><code>artery:<b>${esc(e.lib)}</b>:${esc(e.event)}</code><span>${e.fields.map(([k, v]) => `${esc(k)} <i>${esc(String(v))}</i>`).join(', ')}</span></li>`

  const panels = tour.stops
    .map((s, i) => `<div class="stop" role="tabpanel" id="stop-${s.id}" aria-labelledby="tab-${s.id}"${i === 0 ? '' : ' hidden'}>
        <div class="stop-code"><p class="stop-label">Your code</p>${codeTabs(s.id, s.code, codeBlock, esc)}</div>
        <div class="stop-events"><p class="stop-label">What it published</p><ol class="stream">${s.events.map(eventLine).join('')}</ol><a class="more" href="docs/modules/${s.module}/">${esc(s.title)} reference</a></div>
      </div>`)
    .join('\n')

  const groups = new Map()
  for (const m of does) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  const catalog = [...groups]
    .map(([group, list]) => `<section class="shelf"><h3>${esc(group)}</h3><ul>${list
      .map((m) => `<li><a href="docs/modules/${m.id}/"><strong>${esc(m.title)}</strong><span>${esc(m.blurb)}</span></a></li>`)
      .join('')}</ul></section>`)
    .join('\n')

  const byId = new Map(modules.map((m) => [m.id, m]))
  const needs = NEEDS.map(([need, ids]) => `<li><strong>${esc(need)}</strong><span>${ids.map((id) => `<a href="docs/modules/${id}/">${esc(byId.get(id).title)}</a>`).join('')}</span></li>`).join('')

  const film = video
    ? `<section class="film" id="film" aria-labelledby="film-title">
  <h2 id="film-title">Follow <em>one drop.</em></h2>
  <video controls playsinline preload="none" width="1920" height="1080" poster="assets/video/poster.jpg" aria-label="Artery launch film, ${video.seconds} seconds">
    <source src="assets/video/artery-launch.mp4" type="video/mp4">
    <a href="assets/video/artery-launch.mp4">Download the film</a>
  </video>
</section>`
    : ''

  return `<main id="main">
<section class="hero" aria-labelledby="hero-title">
  <div class="hero-inner">
    <div class="hero-copy">
      <h1 class="hero-h1" id="hero-title"><span class="hero-title"><span class="hero-title-text" data-text="ARTERY">Artery</span></span>
      <span class="hero-tagline">the <em>framework</em> for Blood. <span class="uline">Batteries included</span>.</span></h1>
      <p class="hero-lead">Controllers, an ORM, pages in React, Vue or Svelte, jobs, e-mail, cache and API docs. And ten libraries that come with it, for login, telemetry, files, payments, AI and more. Written together, tested together, and they already know each other.</p>
      <div class="hero-cta">
        <a class="btn btn-red" href="docs/start/">Get started</a>
        <a class="btn btn-ghost" href="#libraries">See the libraries</a>
        ${video ? '<a class="btn btn-play" href="#film" data-play-film><svg viewBox="0 0 12 14" width="11" height="13" aria-hidden="true"><path d="M0 0l12 7-12 7z" fill="currentColor"/></svg>Watch the film</a>' : ''}
      </div>
      <p class="hero-status">Early pre-alpha, for Blood 0.0.30. <a href="docs/start/#install-blood">Install Blood first</a></p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="hero-stage">
        <div class="hero-ring hero-ring-a"></div>
        <div class="hero-ring hero-ring-b"></div>
        <div class="hero-year"><span>2027</span><small>the year of the blood</small></div>
        <img class="hero-mascot" src="assets/img/mascot.svg" alt="" width="360" height="420">
      </div>
    </div>
  </div>
</section>

<section class="needs" id="needs" aria-labelledby="needs-title">
  <div class="wrap needs-grid">
    <div class="lead-in">
      <h2 id="needs-title">What does your app need? <em>It's in there.</em></h2>
      <p>No afternoon spent comparing packages, and no glue between them. One framework, one version number, one place to look things up.</p>
      <a class="more" href="#modules">Piece by piece</a>
    </div>
    <ul class="needs-list">${needs}</ul>
  </div>
</section>

<section class="libs" id="libraries" aria-labelledby="libraries-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="libraries-title">And its <em>libraries.</em></h2>
      <p>The larger things, each with a name. They come with the framework, and each also works alone in a project you have.</p>
    </div>
    <ul class="libs-grid">${libraries.map((m) => `<li><a href="docs/modules/${m.id}/"><strong>${esc(m.title)}</strong><span>${esc(m.blurb)}</span></a></li>`).join('')}</ul>
  </div>
</section>

<section class="reader" id="start-app" aria-labelledby="start-app-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="start-app-title">Start with <em>an app.</em></h2>
      <p>Not with an empty folder. People can already sign up, sign in and get a new password, by an e-mail that a background job sends.</p>
      <dl>
        <div><dt>Save, and see it</dt><dd><code>artery dev</code> builds and starts again on each change. If the code does not compile, the app from before keeps running.</dd></div>
        <div><dt>One command for a whole resource</dt><dd><code>make:crud</code> writes the model, its table, a list with search and pages, the forms and a test. <code>make:migration</code> changes a table later, and can undo it.</dd></div>
        <div><dt>At eight, on weekdays</dt><dd><code>cron("0 8 * * mon-fri", "America/Sao_Paulo", SendDigest {})</code> puts a job in the queue at those times, one each time, even with several servers.</dd></div>
        <div><dt>Ready for a server</dt><dd>A <code>Dockerfile</code>, <code>/health</code>, and SQLite, PostgreSQL, MySQL or MariaDB.</dd></div>
      </dl>
      <a class="more" href="docs/start/">Getting started</a>
    </div>
    ${codeBlock(SESSION, 'sh')}
  </div>
</section>

<section class="reader" id="controllers" aria-labelledby="controllers-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="controllers-title">Write a <em>controller.</em></h2>
      <p>A model, its routes, and what they do. A post that is not there answers 404, and one that breaks a rule answers 422, without you writing either.</p>
      <p class="aside">Post a title that is too short and a body that is a number, and the caller hears about both:</p>
      ${codeBlock(tour.refusal, 'json')}
      <a class="more" href="docs/modules/controller/">Controller reference</a>
    </div>
    ${codeTabs('crud', tour.controller, codeBlock, esc)}
  </div>
</section>

<section class="reader data" id="pages" aria-labelledby="pages-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="pages-title">Pages in React, <em>Vue or Svelte.</em></h2>
      <p>The controller names the page and gives it data. There is no API in between to write, call and keep in step.</p>
      <dl>
        <div><dt>Forms that answer</dt><dd>What breaks a rule goes back to the form, next to its field. What works says so on the next page.</dd></div>
        <div><dt>At once</dt><dd>Change a page and it changes in the browser. React and Vue keep what you had typed. Vite runs inside <code>artery dev</code>.</dd></div>
        <div><dt>Typed</dt><dd>The TypeScript types of a page's props are written from your Blood structs.</dd></div>
        <div><dt>Drawn on the server too</dt><dd>The first visit arrives ready, so it shows sooner and search engines read it. If that part is down, the browser draws.</dd></div>
        <div><dt>In your reader's language</dt><dd>A new app speaks English and Portuguese. Add one file for Spanish, French, Japanese or any of 16 languages.</dd></div>
      </dl>
      <a class="more" href="docs/modules/inertia/">Inertia reference</a>
    </div>
    ${codeTabs('pages-code', tour.pages, codeBlock, esc)}
  </div>
</section>

<section class="reader" id="login" aria-labelledby="login-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="login-title">People sign in <em>with a finger.</em></h2>
      <p>Or a face, or the PIN of their device. A new app has it on its sign in page, beside the password, and an account page where people look after the rest.</p>
      <dl>
        <div><dt>A second factor</dt><dd>Set up with a QR code that your app draws itself. "Remember this device" skips the code for 30 days, never the password.</dd></div>
        <div><dt>API tokens</dt><dd>For a phone app or a script. Each says what it may do, and one line in the controller asks for it.</dd></div>
        <div><dt>Other ways in</dt><dd>Google, GitHub, or the OpenID Connect provider of a company. Teams, with invitations by e-mail.</dd></div>
      </dl>
      <a class="more" href="docs/modules/login/">AuthKit reference</a>
    </div>
    ${codeTabs('login-code', tour.login, codeBlock, esc)}
  </div>
</section>

<section class="docs-shot" id="api-docs" aria-labelledby="api-docs-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="api-docs-title">The docs <em>write themselves.</em></h2>
      <p>Your controllers already say everything. A few lines serve it at <code>/docs</code>: every route, every rule, and a button to try it. Scalar by default; Swagger, Redoc and Stoplight Elements if you prefer. This is the page of <code>examples/blog</code>.</p>
    </div>
    <img src="assets/img/api-docs.webp" alt="The generated documentation of a blog API: the list of routes, the rules of the body of POST /posts and a request ready to send" width="1440" height="820" loading="lazy">
    <a class="more" href="docs/modules/openapi/">OpenAPI reference</a>
  </div>
</section>

<section class="docs-shot" id="dashboard" aria-labelledby="dashboard-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="dashboard-title">See what <em>each request did.</em></h2>
      <p>Open <code>/telescope</code> and pick a request: the queries it ran, the events it published, and what failed. Passwords and the values of your queries are not kept. The same goes to Grafana, Datadog or Honeycomb, with <a href="docs/modules/telescope-otlp/">OpenTelemetry</a>.</p>
    </div>
    <img src="assets/img/dashboard.webp" alt="The Telescope dashboard: a list of requests, and one of them open with its two database queries on a timeline" width="1440" height="820" loading="lazy">
    <a class="more" href="docs/modules/telescope-ui/">Telescope reference</a>
  </div>
</section>

<section class="reader data" id="orm" aria-labelledby="orm-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="orm-title">Your data, <em>as plain structs.</em></h2>
      <p>The ORM turns a struct into a model. The compiler checks the columns you filter by, and no query runs behind your back.</p>
      <dl>
        <div><dt>Relations without N+1</dt><dd>Ask with <code>preload</code>, at as many levels as you need. The posts of 20 users, or 500, are one query.</dd></div>
        <div><dt>All or nothing</dt><dd>Put <code>provide { Atomic() }</code> around the work. A failure undoes the rows, and their events are never sent.</dd></div>
        <div><dt>The rest of the job</dt><dd>Migrations, full-text search, soft deletes, hooks, pagination, factories and seeders.</dd></div>
      </dl>
      <a class="more" href="docs/modules/orm/">ORM reference</a>
    </div>
    ${codeBlock(tour.model, 'blood')}
  </div>
</section>

<section class="reader" id="services" aria-labelledby="services-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="services-title">Call another service <em>like your own.</em></h2>
      <p>Declare its API the way you declare a controller. The calls are written for you, and a controller uses it as it uses anything else.</p>
      <dl>
        <div><dt>It does not hang</dt><dd>A slow service is given up, a call that is safe to repeat is tried again, and one that keeps failing is left alone for a while. One line on the declaration changes any of it.</dd></div>
        <div><dt>Down is an answer</dt><dd>Your caller gets a 503, or whatever you say with <code>??</code>.</dd></div>
        <div><dt>Tests without a network</dt><dd>The test says what the other side answers, also when it does not.</dd></div>
      </dl>
      <a class="more" href="docs/modules/client/">HTTP client reference</a>
    </div>
    ${codeTabs('client-code', tour.client, codeBlock, esc)}
  </div>
</section>

<section class="docs-shot" id="traces" aria-labelledby="traces-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="traces-title">One request, <em>through every app.</em></h2>
      <p>When one Artery app calls another, both write in the same trace. Set <code>OTEL_EXPORTER_OTLP_ENDPOINT</code> in each and see it whole in Grafana, Datadog or any OpenTelemetry collector. This is Grafana: a shop asks for an order, and the query is the other app's.</p>
    </div>
    <img src="assets/img/trace.webp" alt="A trace in Grafana: the request of the shop, its call, the request of the orders app inside it, and the database query inside that" width="1952" height="982" loading="lazy">
    <div class="lead-in"><p>Without Grafana, Telescope does it too, in three ways. <strong>Standalone</strong>: each app shows itself. <strong>Control plane</strong>: the apps send what they record to a central one. <strong>Federated</strong>: each app keeps its own, and one dashboard reads them all.</p></div>
    <a class="more" href="docs/modules/telescope-fleet/">Telescope for several apps</a>
  </div>
</section>

<section class="docs-shot" id="workflows" aria-labelledby="workflows-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="workflows-title">Long work, <em>finished anyway.</em></h2>
      <p>Close a month, wait two days for an approval, then send it. Each step is kept, so a crash or a deploy goes on from the last one. Start a hundred children and wait for them all. When it fails for good, what it did is undone. See every run, cancel it or try it again, and see the files people sent on the page beside it.</p>
    </div>
    <img src="assets/img/durable.webp" alt="The Durable dashboard: the runs of an app called billing, and one of them open with its steps: add up, wait for the approval, send" width="1440" height="820" loading="lazy">
    <div class="lead-in"><p>It works for one app and for many. <strong>Standalone</strong>: each app keeps its own. <strong>Control plane</strong>: one app keeps the runs and files of the others, which then need no database for them. <strong>Federated</strong>: each keeps its own, and one dashboard shows them all. Your controllers are the same in the three.</p></div>
    <a class="more" href="docs/modules/durable-fleet/">Workflows of several apps</a>
  </div>
</section>

<section class="docs-shot" id="live" aria-labelledby="live-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="live-title">Change it live, <em>without a deploy.</em></h2>
      <p>Turn a flag on, change a value, a key or the address of another service on a page of one app. The apps that follow it hear at once and use it in the next request. If that app is down, they go on with what they had.</p>
    </div>
    <img src="assets/img/flags.webp" alt="The flags dashboard of an app called billing: a list of flags with switches, and one of them open, on for two groups and for 20% of everyone else" width="1440" height="820" loading="lazy">
    <div class="lead-in"><p>Even the database. The app tries the new one first, and moves to it between two requests. When something is wrong with it, the app stays where it was. The data does not move by itself: you copy it before.</p></div>
    <a class="more" href="docs/modules/config-fleet/">Config of several apps</a>
  </div>
</section>

${film}

<section class="reader" id="together" aria-labelledby="together-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="together-title">They already <em>know each other.</em></h2>
      <p>One configuration links the modules. You say how; they do the talking.</p>
      <dl>
        <div><dt>Agents and permissions</dt><dd>An agent sees and calls only the tools its user is allowed to use.</dd></div>
        <div><dt>Payments and resilience</dt><dd>When the gateway does not answer, the charge is repeated with the same idempotency key.</dd></div>
        <div><dt>Files and permissions</dt><dd>An upload that stopped half way goes on from there. Your app says who may have a file, and Caddy or nginx sends it.</dd></div>
        <div><dt>Everything and Telescope</dt><dd>What a request does, in any module, is recorded under one trace.</dd></div>
      </dl>
      <a class="more" href="docs/modules/app/">App reference</a>
    </div>
    ${codeBlock(tour.together, 'blood')}
  </div>
</section>

<section class="reader" id="ai" aria-labelledby="ai-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="ai-title">Ask a model. <em>Get your own type.</em></h2>
      <p>The rules on your struct tell the model what to write, and check what it wrote. An answer that breaks one goes back with the reason.</p>
      <dl>
        <div><dt>Any model</dt><dd>Claude, OpenAI, or a local server that speaks its format. Changing one for the other is one line.</dd></div>
        <div><dt>Tools like controllers</dt><dd>A service becomes tools for your agent and for MCP clients. Permissions, budgets and approvals apply.</dd></div>
        <div><dt>As it is written</dt><dd>Read text while it arrives, and stop when you have enough. A cut answer never runs a tool.</dd></div>
      </dl>
      <a class="more" href="docs/modules/ai/">AI reference</a>
    </div>
    ${codeBlock(tour.ai, 'blood')}
  </div>
</section>

<section class="reader" id="chat" aria-labelledby="chat-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="chat-title">A chat in the browser. <em>One controller.</em></h2>
      <p>The page is <code>useChat</code> from the Vercel AI SDK, as it comes. The answer arrives as it is written, and everyone else is answered meanwhile.</p>
      <dl>
        <div><dt>Asks before it acts</dt><dd>A tool that changes something waits for a yes in the page. It then runs once at most, whatever the browser sends.</dd></div>
        <div><dt>The server remembers</dt><dd>Chats are kept in memory or in your database. What the browser claims about the past is ignored.</dd></div>
        <div><dt>Stop means stop</dt><dd>Close the page or press Stop, and the model is no longer asked. What it had written is kept.</dd></div>
      </dl>
      <a class="more" href="docs/modules/chat/">Chat reference</a>
    </div>
    ${codeTabs('chat-code', tour.chat, codeBlock, esc)}
  </div>
</section>

<section class="tour" id="tour" aria-labelledby="tour-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="tour-title">Call a module. <em>Read what happened.</em></h2>
      <p>Your controllers make ordinary calls, and the modules publish the events. Nothing here is a mock-up: this code ran, and these are the events it published.</p>
    </div>
    <div class="tour-tabs" role="tablist" aria-label="Modules" data-tabs>${tabs}</div>
    ${panels}
  </div>
</section>

<section class="reader" id="readers" aria-labelledby="reader-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="reader-title">Nothing happens <em>in silence.</em></h2>
      <p>Every module publishes what it does, and anyone can read it. A reader is a layer you provide around your program. This one counts denied requests and passes every event on, so the next reader gets them too.</p>
      <dl>
        <div><dt>Nobody listening?</dt><dd>Then the payload is never built. A program that provides no reader stays silent.</dd></div>
        <div><dt>In tests</dt><dd><code>Events.Recorded()</code> keeps the events, so a test can assert on what happened inside.</dd></div>
        <div><dt>No secrets</dt><dd>Passwords, tokens, session ids and key material are kept out of every payload.</dd></div>
      </dl>
      <a class="more" href="docs/events/">How events work</a>
    </div>
    ${codeBlock(tour.reader, 'blood')}
  </div>
</section>

<section class="shelves" id="modules" aria-labelledby="modules-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="modules-title">The framework, <em>piece by piece.</em></h2>
      <p>One repository, one version, tested together. Use all of it or one piece. What a piece does not do yet is written on its page.</p>
    </div>
    <div class="shelf-grid">${catalog}</div>
  </div>
</section>

<section class="begin" aria-labelledby="begin-title">
  <div class="wrap begin-grid">
    <div>
      <h2 id="begin-title">Open a terminal.</h2>
      <ol class="steps">
        <li><p>Install the Blood toolchain</p><div class="cmd"><code>${esc(INSTALL)}</code><button class="copy-btn" type="button" data-copy-text="${esc(INSTALL)}" aria-label="Copy the install command">Copy</button></div></li>
        <li><p>Install Artery</p><div class="cmd"><code>${esc(GET)}</code><button class="copy-btn" type="button" data-copy-text="${esc(GET)}" aria-label="Copy the command that installs Artery">Copy</button></div></li>
        <li><p>Start an app, with login, API docs and a dashboard</p><div class="cmd"><code>${esc(NEW)}</code><button class="copy-btn" type="button" data-copy-text="${esc(NEW)}" aria-label="Copy the command that starts an app">Copy</button></div></li>
      </ol>
      <p class="begin-next">Already have a project? <a href="docs/start/#add-artery-to-a-project">Add Artery to it</a>, whole or one module.</p>
    </div>
    <img src="assets/img/mascot.svg" alt="" width="240" height="280" loading="lazy">
  </div>
</section>
</main>`
}
