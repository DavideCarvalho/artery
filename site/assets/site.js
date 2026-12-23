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

  /* ------------------------------------------------------- landing: tour */
  function initTabs() {
    for (const list of $$('[data-tabs]')) initTabList(list)
  }

  function initTabList(list) {
    const tabs = $$('[role="tab"]', list)
    const select = (tab, focus) => {
      for (const t of tabs) {
        const on = t === tab
        t.setAttribute('aria-selected', on ? 'true' : 'false')
        t.tabIndex = on ? 0 : -1
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on
      }
      if (focus) tab.focus()
      list.scrollTo({ left: tab.offsetLeft - list.clientWidth / 2 + tab.clientWidth / 2, behavior: reducedMotion ? 'auto' : 'smooth' })
    }
    list.addEventListener('click', (e) => {
      const tab = e.target.closest('[role="tab"]')
      if (tab) select(tab)
    })
    list.addEventListener('keydown', (e) => {
      const at = tabs.indexOf(document.activeElement)
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]
      if (at < 0 || to === undefined) return
      e.preventDefault()
      select(tabs[(to + tabs.length) % tabs.length], true)
    })
  }

  function initFilm() {
    const link = $('[data-play-film]')
    const video = $('.film video')
    if (!link || !video) return
    link.addEventListener('click', () => {
      const started = video.play()
      if (started) started.catch(() => {})
    })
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

  initTabs()
  initFilm()
  initMenu()
  initSearch()
  initToc()

  /* keep the current page visible in a long sidebar, without moving the page */
  const side = $('.sidebar')
  const here = $('.sidebar a.is-active')
  if (side && here && here.offsetTop > side.clientHeight * 0.7) side.scrollTop = here.offsetTop - side.clientHeight / 2
})()
