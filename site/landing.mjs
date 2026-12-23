// The landing page. `tour` holds real code from examples/tour and the events
// that running it produced (see sync-tour.mjs).
const ADD = 'blood pkg add github:DavideCarvalho/artery@v0.1.0 --name artery.lock --path packages/artery-lock'
const INSTALL = 'curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh'

export function landingBody({ SITE, modules, tour, video, esc, codeBlock }) {
  const tabs = tour.stops
    .map((s, i) => `<button type="button" role="tab" id="tab-${s.id}" aria-controls="stop-${s.id}" aria-selected="${i === 0}"${i === 0 ? '' : ' tabindex="-1"'}>${esc(s.title)}</button>`)
    .join('')

  const eventLine = (e, i) => `<li style="--i:${i}"><time>${e.ts} ms</time><code>artery:<b>${esc(e.lib)}</b>:${esc(e.event)}</code><span>${e.fields.map(([k, v]) => `${esc(k)} <i>${esc(String(v))}</i>`).join(', ')}</span></li>`

  const panels = tour.stops
    .map((s, i) => `<div class="stop" role="tabpanel" id="stop-${s.id}" aria-labelledby="tab-${s.id}"${i === 0 ? '' : ' hidden'}>
        <div class="stop-code"><p class="stop-label">Your code</p>${codeBlock(s.code, 'blood')}</div>
        <div class="stop-events"><p class="stop-label">What it published</p><ol class="stream">${s.events.map(eventLine).join('')}</ol><a class="more" href="docs/modules/${s.module}/">${esc(s.title)} reference</a></div>
      </div>`)
    .join('\n')

  const groups = new Map()
  for (const m of modules) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  const catalog = [...groups]
    .map(([group, list]) => `<section class="shelf"><h3>${esc(group)}</h3><ul>${list
      .map((m) => `<li><a href="docs/modules/${m.id}/"><strong>${esc(m.title)}</strong><span>${esc(m.blurb)}</span></a></li>`)
      .join('')}</ul></section>`)
    .join('\n')

  const film = video
    ? `<section class="film" id="film" aria-labelledby="film-title">
  <h2 id="film-title">2027, <em>the year of the blood</em></h2>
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
      <span class="hero-tagline">the <em>framework</em> for Blood. Every action <span class="uline">emits an event</span>.</span></h1>
      <p class="hero-lead">HTTP, auth, cache, payments, durable workflows and the rest of ${modules.length} modules, in one workspace. Each one publishes what it does, so your logs, metrics and audit trail read the same stream.</p>
      <div class="hero-cta">
        <a class="btn btn-red" href="docs/start/">Get started</a>
        <a class="btn btn-ghost" href="#modules">See the modules</a>
        ${video ? '<a class="btn btn-play" href="#film" data-play-film><svg viewBox="0 0 12 14" width="11" height="13" aria-hidden="true"><path d="M0 0l12 7-12 7z" fill="currentColor"/></svg>Watch the film</a>' : ''}
      </div>
      <p class="hero-status">Early pre-alpha, for Blood 0.0.19. <a href="docs/start/#install-blood">Install Blood first</a></p>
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

<section class="tour" id="tour" aria-labelledby="tour-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="tour-title">Call a module. <em>Read what happened.</em></h2>
      <p>You write ordinary calls and the modules publish the events. Nothing here is a mock-up: this code ran, and these are the events it published.</p>
    </div>
    <div class="tour-tabs" role="tablist" aria-label="Modules" data-tabs>${tabs}</div>
    ${panels}
  </div>
</section>

<section class="reader" id="readers" aria-labelledby="reader-title">
  <div class="wrap reader-grid">
    <div class="lead-in">
      <h2 id="reader-title">Anyone <em>can read them.</em></h2>
      <p>A reader is a layer you provide around your program. This one counts denied requests and passes every event on, so the next reader gets them too.</p>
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

${film}

<section class="shelves" id="modules" aria-labelledby="modules-title">
  <div class="wrap">
    <div class="lead-in">
      <h2 id="modules-title">${modules.length} modules, <em>built in.</em></h2>
      <p>They ship together and are tested together. Time and randomness are arguments, so the same inputs always give the same result.</p>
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
        <li><p>Add a module to your project</p><div class="cmd"><code>${esc(ADD)}</code><button class="copy-btn" type="button" data-copy-text="${esc(ADD)}" aria-label="Copy the command that adds a module">Copy</button></div></li>
      </ol>
      <p class="begin-next">To add the whole framework, see <a href="docs/start/#add-artery-to-a-project">Getting started</a>.</p>
    </div>
    <img src="assets/img/mascot.svg" alt="" width="240" height="280" loading="lazy">
  </div>
</section>
</main>`
}
