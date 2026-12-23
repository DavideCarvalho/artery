/* Artery docs site — progressive enhancement. No dependencies. */
(() => {
  'use strict'

  const docEl = document.documentElement
  docEl.classList.add('js')
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  /* ---------------------------------------------------------------- copy */
  function copyText(text, btn) {
    const done = () => {
      if (!btn) return
      const old = btn.dataset.label || btn.textContent
      btn.dataset.label = old
      btn.textContent = 'copied'
      btn.classList.add('is-copied')
      clearTimeout(btn._copyTimer)
      btn._copyTimer = setTimeout(() => {
        btn.textContent = old
        btn.classList.remove('is-copied')
      }, 1400)
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done))
    } else fallbackCopy(text, done)
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy') } catch (_) {}
    ta.remove()
    done()
  }
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy], [data-copy-text]')
    if (!btn) return
    let text = btn.dataset.copyText
    if (text == null) {
      const block = btn.closest('figure')
      const code = block && block.querySelector('pre code')
      text = code ? code.textContent : ''
    }
    copyText(text, btn)
  })

  /* ------------------------------------------------------------- reveal */
  const revealEls = $$('.reveal')
  if (revealEls.length && 'IntersectionObserver' in window && !reducedMotion) {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          io.unobserve(entry.target)
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    revealEls.forEach((el) => io.observe(el))
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'))
  }

  /* ----------------------------------------------------- shared payloads */
  const PAYLOADS = {
    http: { request: 'method=GET path=/v1/orders', matched: 'route=orders.show param=42', unmatched: 'path=/nope status=404', response: 'status=200 dur_ms=14', error: 'status=500' },
    context: { bound: 'request_id=req_8f2a tenant=acme', released: 'request_id=req_8f2a', missing: 'where=handler' },
    cache: { hit: 'key=orders:42 ttl_ms=9000', miss: 'key=orders:77', set: 'key=orders:77 bytes=512', forget: 'key=orders:77', evict: 'reason=capacity entries=1000' },
    lock: { acquired: 'name=invoice:42 ttl_ms=30000', released: 'name=invoice:42', expired: 'name=invoice:42', conflict: 'name=invoice:42 held_ms=1200' },
    limiter: { allowed: 'key=ip:1.2.3.4 remaining=41', blocked: 'key=ip:1.2.3.4 retry_after_s=30', penalized: 'key=ip:1.2.3.4 points=5', reset: 'key=ip:1.2.3.4' },
    session: { created: 'id=s_9c1f ttl_ms=120000', loaded: 'id=s_9c1f', rotated: 'reason=login', destroyed: 'reason=logout', invalid: 'id=s_0000' },
    flags: { evaluated: 'key=new_checkout variant=on reason=rule', changed: 'key=new_checkout version=7', error: 'key=new_checkout fallback=off' },
    authz: { decided: 'subject=user:7 action=invoice:write allow=true', denied: 'subject=user:7 action=invoice:write', cache_hit: 'key=user:7|invoice:read', cache_invalidated: 'count=12' },
    filter: { query_parsed: 'fields=status,created_at sort=-created_at', invalid: 'field=status reason=not_in_allowlist', sorted: 'by=created_at desc=true' },
    config: { published: 'app=shop env=production label=latest version=14', entry_changed: 'key=db.host kind=changed secret=true', rolled_back: 'from=14 to=13', secret_read: 'key=db.password by=admin' },
    resilience: { retry: 'op=payments.charge attempt=2 delay_ms=200', breaker_opened: 'breaker=stripe failures=5', breaker_half_open: 'breaker=stripe', breaker_closed: 'breaker=stripe', timeout: 'op=payments.charge after_ms=2000', fallback: 'op=payments.charge' },
    durable: { run_started: 'run=ord_218 workflow=fulfil', step_completed: 'run=ord_218 step=reserve seq=1', step_failed: 'run=ord_219 step=charge attempt=1 retry=true', run_waiting: 'run=ord_219 signal=payment_confirmed', signal_received: 'run=ord_219 signal=payment_confirmed', run_completed: 'run=ord_218 dur_ms=412', run_failed: 'run=ord_220 error=card_declined' },
    hash: { hashed: 'alg=argon2id', verified: 'ok=true rehash=false', rehash_needed: 'alg=argon2id param=memory' },
    encryption: { encrypted: 'key=k1 alg=aes-256-gcm bytes=64', decrypted: 'key=k1 bytes=64', rejected: 'reason=bad_tag' },
    crypto: { encrypted: 'key=svc-flags v=3 alg=aes256-gcm', decrypted: 'key=svc-flags v=2', signed: 'key=release v=1 alg=ed25519', verified: 'key=release v=1 ok=true', key_rotated: 'key=svc-flags new_version=4', envelope_rejected: 'reason=stale age_s=412' },
    authkit: { token_issued: 'id=pat_31 hash=blake2 scope="read write"', token_revoked: 'id=pat_31', token_rejected: 'reason=expired', locked_out: 'account=user:7 until_ms=175000', unlocked: 'account=user:7' },
    payments: { charged: 'id=pay_882 amount=4990 currency=BRL', charge_failed: 'id=pay_883 reason=insufficient_funds', refunded: 'id=pay_882 amount=2000', renewed: 'sub=sub_14 period=2027-01', past_due: 'sub=sub_15 attempt=3', canceled: 'sub=sub_15 mode=period_end', webhook_rejected: 'reason=timestamp_too_old' },
    media: { attached: 'id=med_5 owner=product:42 collection=images mime=image/png bytes=18244', rejected: 'reason=size_limit bytes=9000000', converted: 'name=thumb mode=lazy bytes=4201', deleted: 'id=med_5' },
    cms: { created: 'collection=posts id=post_9 locale=en status=draft', updated: 'collection=posts id=post_9', published: 'collection=posts id=post_9 version=3', unpublished: 'collection=posts id=post_9', version_restored: 'collection=posts id=post_9 from=2 to=4', validation_failed: 'field=title rule=required' },
    collaboration: { auth_denied: 'doc=roadmap subject=user:9 reason=no_rule', document_saved: 'doc=roadmap revision=41', revision_conflict: 'doc=roadmap expected=40 actual=41', version_restored: 'doc=roadmap version=v12', comment_created: 'doc=roadmap id=cmt_3 anchor=12..48', presence_joined: 'doc=roadmap peer=p_2', presence_expired: 'doc=roadmap peer=p_1' },
    agent: { run_started: 'run=ag_4 steps_max=8 tools=5', tool_called: 'tool=search args={"q":"blood"}', tool_denied: 'tool=refund reason=requires_confirmation', proposal_pending: 'proposal=p_7 tool=refund', proposal_decided: 'proposal=p_7 approved=true', run_completed: 'run=ag_4 steps=3 tokens=812', run_failed: 'run=ag_5 reason=max_steps' },
    sail: { compose_generated: 'services=app,db,redis', port_resolved: 'service=db port=5433 collision=true', config_merged: 'files=.env,.env.local' },
    telescope: { entry_recorded: 'type=request trace=tr_f3a1', entry_dropped: 'reason=sampled type=query', alert_triggered: 'rule=exceptions_new window_ms=60000 count=4', alert_resolved: 'rule=exceptions_new' },
    'telescope-server': { entry_ingested: 'app=shop count=24 trace=tr_f3a1', entry_deduplicated: 'app=shop id=ev_128', auth_rejected: 'app=shop reason=token_expired', retention_pruned: 'app=shop removed=1120' },
  }

  const SNIPPETS = {
    http: `// subscription: read every route decision\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("http", Audit.new())\n\n// in the built-in router, the event is emitted in place\nlet report = bus.emit("http", "matched",\n    Payload.map(\n        [Field { key: "route", value: Payload.text("orders.show") },\n         Field { key: "param", value: Payload.text("42") }]),\n    trace_id, now_ms)`,
    cache: `// read every cache hit and miss your app produces\nlet mut bus: Bus<Metrics> = Bus.new<Metrics>()\nlet _ = bus.subscribe_lib("cache", Metrics.new())\n\npub fn remember(bus: Bus<Metrics>, key: str, now_ms: u64) {\n    let event = DiagnosticEvent.channel("artery:cache:hit", now_ms)\n    // the cache module emits: hit | miss | set | forget | evict\n}`,
    lock: `// leases emit when taken, released, expired or contended\nlet mut bus: Bus<Relay> = Bus.new<Relay>()\nlet _ = bus.subscribe_lib("lock", Relay.all())\n\n// subscriber filters: by lib, event, phase or whole channel\nlet _ = bus.subscribe_channel("artery:lock:conflict", Relay.all())`,
    limiter: `// every consume decision is an event\n// allowed | blocked | penalized | reset\nlet mut bus: Bus<Alerts> = Bus.new<Alerts>()\nlet _ = bus.subscribe_lib("limiter", Alerts.new())\n\n// a reader can react without touching the limiter\nimpl Handler for Alerts {\n    fn on_event(mut h: Alerts, e: DiagnosticEvent) -> () fails { HandlerError } {\n        if e.event == "blocked" { h.blocked += 1 }\n    }\n}`,
    flags: `// evaluations carry key, variant and reason\n// evaluated | changed | error\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_event("evaluated", Audit.new())\nlet _ = bus.subscribe_channel("artery:flags:changed", Audit.new())`,
    authz: `// decisions, denials and cache hits all emit\n// decided | denied | cache_hit | cache_invalidated\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("authz", Audit.new())\n\n// explain a decision from the recorded trail\nlet report = bus.emit("authz", "denied", payload, trace_id, now_ms)\nassert report.listened()`,
    config: `// publishing a document version emits\n// published | entry_changed | rolled_back | secret_read\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("config", Audit.new())\n\n// secrets are values in the payload; redact before you ship\nlet dropped = redact_input(entry, RedactOptions.default())`,
    durable: `// runs, steps, waits and signals are all events\n// run_started | step_completed | step_failed | run_waiting | signal_received | ...\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("durable", Audit.new())\n\n// replay recorded envelopes into another bus without changing them\nbus.replay(events)`,
    payments: `// money movement emits at the manager, after the driver answers\n// charged | charge_failed | refunded | renewed | past_due | canceled\nlet mut bus: Bus<Ledger> = Bus.new<Ledger>()\nlet _ = bus.subscribe_lib("payments", Ledger.new())\n\n// rejected webhooks emit too: webhook_rejected\nlet _ = bus.subscribe_event("webhook_rejected", SecurityLog.new())`,
    cms: `// drafts, publishes and restores emit\n// created | updated | published | unpublished | version_restored\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("cms", Audit.new())\nlet _ = bus.subscribe_span("cms", "publish", Audit.new())`,
    media: `// attach, rejection, conversion and deletion are visible\n// attached | rejected | converted | deleted\nlet mut bus: Bus<Costs> = Bus.new<Costs>()\nlet _ = bus.subscribe_lib("media", Costs.new())`,
    agent: `// agent governance is observable by default\n// run_started | tool_called | tool_denied | proposal_pending | ...\nlet mut bus: Bus<Oversight> = Bus.new<Oversight>()\nlet _ = bus.subscribe_event("tool_denied", Oversight.new())\nlet _ = bus.subscribe_event("proposal_pending", Oversight.new())`,
    crypto: `// every key operation lands in the audit stream\n// encrypted | decrypted | signed | verified | key_rotated | envelope_rejected\nlet mut bus: Bus<KeyAudit> = Bus.new<KeyAudit>()\nlet _ = bus.subscribe_lib("crypto", KeyAudit.new())`,
    collaboration: `// auth, saves, conflicts, comments and presence\n// auth_denied | document_saved | revision_conflict | comment_created | presence_joined\nlet mut bus: Bus<RoomLog> = Bus.new<RoomLog>()\nlet _ = bus.subscribe_lib("collaboration", RoomLog.new())`,
  }
  const GENERIC_SNIPPET = (id, title) => `// read everything "${title}" emits from the Artery bus\nlet mut bus: Bus<Audit> = Bus.new<Audit>()\nlet _ = bus.subscribe_lib("${id}", Audit.new())\n\n// or filter to a single channel\nlet _ = bus.subscribe_channel("artery:${id}:${'<event>'}", Audit.new())\n\n// emit returns what was matched, delivered or failed\nlet report = bus.emit("${id}", "${'<event>'}", payload, trace_id, now_ms)`

  function payloadFor(modId, evName) {
    const table = PAYLOADS[modId]
    if (table && table[evName]) return table[evName]
    return `ok=true`
  }

  function highlightSnippet(src) {
    let out = esc(src)
    out = out.replace(/(\/\/[^\n]*)/g, '<span class="c-c">$1</span>')
    out = out.replace(/(&quot;[^&\n]*?&quot;)/g, '<span class="c-s">$1</span>')
    out = out.replace(/\b(pub|fn|let|mut|move|impl|trait|struct|enum|if|else|match|return|for|in|while|loop|needs|fails|provide|assert|test|const)\b/g, '<span class="c-k">$1</span>')
    out = out.replace(/\b(u8|u16|u32|u64|i8|i16|i32|i64|f32|f64|bool|str|Bus|Handler|DiagnosticEvent|Payload|Option|Result|Vec|Map|Subscription|Audit|Relay|EmitReport)\b/g, '<span class="c-t">$1</span>')
    return out
  }

  /* -------------------------------------------- landing: hero event bar */
  const MODULE_IDS = ['http', 'cache', 'lock', 'limiter', 'flags', 'authz', 'durable', 'payments', 'media', 'cms', 'agent', 'crypto', 'session', 'collaboration', 'config']
  function initHeroFeed() {
    const feed = $('[data-hero-feed]')
    if (!feed || !window.__EVENTS__) return
    const mods = window.__EVENTS__.modules.filter((m) => MODULE_IDS.includes(m.id))
    if (!mods.length) return
    const counter = $('[data-event-counter]')
    let read = 1284
    let modIdx = 0
    let evIdx = 0
    let batch = []
    mods.forEach((m) => m.events.forEach((ev) => batch.push({ mod: m, ev })))
    batch = batch.filter((b) => b.ev.level !== 'error' || Math.random() > 0.3)
    batch.sort(() => Math.random() - 0.5)
    let cursor = 0
    const fmt = (n) => String(n).padStart(4, '0')

    function tick() {
      const item = batch[cursor % batch.length]
      cursor++
      const pill = document.createElement('span')
      pill.className = 'ev-pill'
      pill.innerHTML = `<b>${esc(item.mod.id)}</b> ${esc(item.ev.name)} <i>${esc(payloadFor(item.mod.id, item.ev.name))}</i> <span class="ev-ok">read &#10003;</span>`
      feed.appendChild(pill)
      const max = Math.max(2, Math.floor(feed.clientWidth / 250))
      while (feed.children.length > max) feed.removeChild(feed.firstElementChild)
      read += 1 + Math.floor(Math.random() * 3)
      if (counter) counter.textContent = `${fmt(read)} events read`
    }
    for (let i = 0; i < 3; i++) tick()
    if (!reducedMotion) setInterval(tick, 1500)
  }

  /* ------------------------------------------- landing: fw explorer */
  function initExplorer() {
    const root = $('[data-explorer]')
    if (!root || !window.__EVENTS__) return
    const list = $('[data-explorer-list]', root)
    const feed = $('[data-explorer-feed]', root)
    const codeEl = $('[data-explorer-code]', root)
    const titleEl = $('[data-explorer-title]', root)
    const copyBtn = $('[data-explorer-copy]', root)
    const modules = window.__EVENTS__.modules
    let active = null
    let selectedId = modules.some((m) => m.id === 'cache') ? 'cache' : modules[0].id
    let timer = null
    let running = false

    for (const m of modules) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'fw-mod-btn'
      btn.dataset.module = m.id
      btn.setAttribute('role', 'tab')
      btn.innerHTML = `<span class="mod-name">${esc(m.title)}</span><span class="count">${m.events.length}</span>`
      btn.addEventListener('click', () => select(m.id))
      list.appendChild(btn)
    }

    function clocks(i) {
      return `14:07:${String((22 + i) % 60).padStart(2, '0')}.${String((i * 137) % 900 + 100)}`
    }

    function makeLine(m, ev, i) {
      const line = document.createElement('div')
      line.className = 'term-line'
      line.innerHTML = `<span class="t-ts">${clocks(i)}</span><span class="t-chan">artery:<b>${esc(m.id)}</b>:${esc(ev.name)}</span><span class="t-pay">{ ${esc(payloadFor(m.id, ev.name))} }</span><span class="t-read">&rarr; Audit</span>`
      return line
    }

    function select(id) {
      selectedId = id
      const m = modules.find((x) => x.id === id)
      if (!m) return
      active = m
      $$('.fw-mod-btn', list).forEach((b) => {
        const on = b.dataset.module === id
        b.classList.toggle('is-active', on)
        b.setAttribute('aria-selected', on ? 'true' : 'false')
      })
      titleEl.innerHTML = `artery &middot; artery:${esc(m.id)} <span class="ev-sep" style="opacity:.5">&middot;</span> ${esc(m.title)}`
      const snippet = SNIPPETS[m.id] || GENERIC_SNIPPET(m.id, m.title)
      codeEl.innerHTML = highlightSnippet(snippet)
      feed.innerHTML = ''
      let i = 0
      const emit = () => {
        if (!active || active.id !== selectedId) return
        const ev = active.events[i % active.events.length]
        feed.appendChild(makeLine(active, ev, i + Math.floor(Math.random() * 40)))
        i++
        while (feed.children.length > 8) feed.removeChild(feed.firstElementChild)
      }
      for (let k = 0; k < Math.min(5, m.events.length); k++) emit()
      clearInterval(timer)
      if (!reducedMotion) timer = setInterval(emit, 1700)
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (!active) return
        copyText(SNIPPETS[active.id] || GENERIC_SNIPPET(active.id, active.title), copyBtn)
      })
    }
    root._select = select
    // Pause timers when off-screen to keep the page calm.
    if ('IntersectionObserver' in window) {
      const vis = new IntersectionObserver((entries) => {
        for (const e of entries) {
          running = e.isIntersecting
          if (running) {
            if (!timer && !reducedMotion) timer = setInterval(() => {
              if (!active) return
              const lines = feed.children.length
              const idx = lines + 7
              const ev = active.events[idx % active.events.length]
              feed.appendChild(makeLine(active, ev, idx))
              while (feed.children.length > 8) feed.removeChild(feed.firstElementChild)
            }, 1900)
          } else if (timer) { clearInterval(timer); timer = null }
        }
      }, { threshold: 0.15 })
      vis.observe(root)
    }
    select(selectedId)
  }

  /* ----------------------------------------------------- docs: sidebar */
  function initMenu() {
    const body = document.body
    const btn = $('[data-menu-toggle]')
    if (!btn) return
    const setOpen = (open) => {
      body.classList.toggle('menu-open', open)
      btn.setAttribute('aria-expanded', open ? 'true' : 'false')
    }
    $$('.menu-sheet a').forEach((a) => a.addEventListener('click', () => setOpen(false)))
    btn.addEventListener('click', () => setOpen(!body.classList.contains('menu-open')))
    $$('[data-menu-close]').forEach((el) => el.addEventListener('click', () => setOpen(false)))
    document.addEventListener('keydown', (e) => { 
      if (e.key !== 'Escape' || !body.classList.contains('menu-open')) return
      setOpen(false)
      btn.focus()
    })
  }

  /* ------------------------------------------------------- docs: search */
  let searchIndexPromise = null
  function loadSearchIndex() {
    if (window.__SEARCH_INDEX__) return Promise.resolve(window.__SEARCH_INDEX__)
    if (searchIndexPromise) return searchIndexPromise
    const root = document.body.dataset.root || './'
    searchIndexPromise = new Promise((resolve) => {
      const s = document.createElement('script')
      s.src = root + 'assets/search-index.js'
      s.onload = () => resolve(window.__SEARCH_INDEX__ || [])
      s.onerror = () => resolve([])
      document.head.appendChild(s)
    })
    return searchIndexPromise
  }

  function initSearch() {
    const modal = $('[data-search-modal]')
    if (!modal) return
    const input = $('[data-search-input]', modal)
    const results = $('[data-search-results]', modal)
    const root = document.body.dataset.root || './'
    let index = []
    let items = []
    let sel = 0

    function highlight(text, terms) {
      let out = esc(text)
      for (const t of terms) {
        if (t.length < 2) continue
        const re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig')
        out = out.replace(re, '<mark>$1</mark>')
      }
      return out
    }

    function render() {
      const q = input.value.trim().toLowerCase()
      const terms = q.split(/\s+/).filter(Boolean)
      if (!terms.length) {
        // popular pages when the query is empty
        items = index.slice(0, 8)
      } else {
        items = index
          .map((p) => {
            const hay = `${p.title} ${p.section} ${p.blurb} ${p.headings.join(' ')} ${p.text}`.toLowerCase()
            let score = 0
            let ok = true
            for (const t of terms) {
              if (!hay.includes(t)) { ok = false; break }
              if (p.title.toLowerCase().includes(t)) score += 12
              if (p.blurb.toLowerCase().includes(t)) score += 5
              if (p.section.toLowerCase().includes(t)) score += 2
              if (p.headings.some((h) => h.toLowerCase().includes(t))) score += 3
            }
            if (!ok) return null
            return { p, score }
          })
          .filter(Boolean)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10)
          .map((x) => x.p)
      }
      sel = 0
      if (!items.length) {
        results.innerHTML = `<div class="search-empty">No matches for &ldquo;${esc(input.value.trim())}&rdquo;. Try &ldquo;cache&rdquo;, &ldquo;events&rdquo; or &ldquo;telescope&rdquo;.</div>`
        return
      }
      results.innerHTML = items
        .map((p, i) => `<a class="search-result${i === 0 ? ' is-selected' : ''}" href="${root}${p.url}" data-idx="${i}">
          <span class="sr-top"><span class="sr-title">${highlight(p.title, terms)}</span><span class="sr-sec">${esc(p.section)}</span></span>
          <span class="sr-blurb">${highlight(p.blurb || p.text.slice(0, 130), terms)}</span>
        </a>`)
        .join('')
    }

    function move(delta) {
      if (!items.length) return
      sel = (sel + delta + items.length) % items.length
      $$('.search-result', results).forEach((el, i) => el.classList.toggle('is-selected', i === sel))
      const cur = $$('.search-result', results)[sel]
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' })
    }

    function open() {
      modal.hidden = false
      input.value = ''
      input.focus()
      loadSearchIndex().then((idx) => { index = idx; render() })
    }
    function close() { modal.hidden = true }

    $$('[data-search-open]').forEach((b) => b.addEventListener('click', open))
    input.addEventListener('input', render)
    modal.addEventListener('mousedown', (e) => { if (e.target === modal) close() })
    document.addEventListener('keydown', (e) => {
      if (modal.hidden) {
        if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''))) {
          e.preventDefault()
          open()
        }
        return
      }
      if (e.key === 'Escape') { close(); return }
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
      if (e.key === 'Enter') {
        const cur = $$('.search-result', results)[sel]
        if (cur) { e.preventDefault(); window.location.href = cur.getAttribute('href') }
      }
    })
  }

  /* ----------------------------------------------------- docs: TOC spy */
  function initToc() {
    const toc = $('.toc')
    if (!toc) return
    const links = $$('a', toc)
    if (!links.length) return
    const map = new Map()
    links.forEach((a) => {
      const id = (a.getAttribute('href') || '').replace('#', '')
      const h = document.getElementById(id)
      if (h) map.set(h, a)
    })
    if (!map.size) return
    if (!('IntersectionObserver' in window)) return
    const visible = new Map()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) visible.set(e.target, e.isIntersecting)
      let current = null
      const headings = Array.from(map.keys())
      for (const h of headings) {
        if (visible.get(h) && h.getBoundingClientRect().top < window.innerHeight * 0.6) { current = h }
      }
      if (!current) {
        const passed = headings.filter((h) => h.getBoundingClientRect().top < 120)
        current = passed[passed.length - 1] || headings[0]
      }
      links.forEach((l) => l.classList.remove('is-active'))
      const a = map.get(current)
      if (a) a.classList.add('is-active')
    }, { rootMargin: '-70px 0px -55% 0px', threshold: 0 })
    map.forEach((_, h) => io.observe(h))
  }

  initHeroFeed()
  initExplorer()
  initMenu()
  initSearch()
  initToc()

  /* keep the current page visible in a long sidebar, without moving the page */
  const side = $('.sidebar')
  const here = $('.sidebar a.is-active')
  if (side && here && here.offsetTop > side.clientHeight * 0.7) side.scrollTop = here.offsetTop - side.clientHeight / 2
})()
