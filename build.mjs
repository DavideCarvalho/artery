#!/usr/bin/env node
// Static site generator for the Blood docs site. No dependencies.
// Usage: node build.mjs   -> writes dist/
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const OUT = join(ROOT, 'dist')
const CONTENT = join(ROOT, 'content')

const SITE = {
  name: 'Blood',
  title: 'Blood: a stupidly fast language for building anything',
  description: 'Memory-safe with typed effects and built-in verification. No garbage collector. Includes a native UI library, and a framework whose events and libraries are built in.',
  github: 'https://github.com/anomalyco/blood',
  discord: 'https://discord.gg/blood-lang',
  repo: 'https://github.com/DavideCarvalho/blood-docs',
  url: 'https://davidecarvalho.github.io/blood-docs/',
}

// ---------------------------------------------------------------------------
// Content model
// ---------------------------------------------------------------------------
const guideTopics = [
  ['language', 'Language', 'The whole language on one card: syntax, types, structs, enums, traits, generics, loops.'],
  ['ownership', 'Ownership & memory', 'One writer or many readers, with no lifetime syntax. The clone ladder and linear types.'],
  ['effects', 'Effects & errors', 'needs, fails, provide, ? and ??, try/catch, defer and errdefer, diagnostic codes.'],
  ['bytes', 'Bytes & text', 'Bytes, [u8], str and Vec<u8>, what copies and what borrows, UTF-8, Reader/Writer.'],
  ['concurrency', 'Concurrency', 'Scoped tasks, fork, all, race, with_timeout, atomics, Mutex, channels.'],
  ['testing', 'Testing & verification', 'Test blocks, assertions, provide, property tests, model checking, blood test flags.'],
  ['packages', 'Packages', 'package.blood, workspace.blood, blood pkg, dependencies, capabilities, publishing.'],
  ['ui', 'Native & terminal UI', 'pkg/ui desktop, iOS, Wasm windows, the UI kit and cell terminal UIs with pkg/tui.'],
  ['perf', 'Performance', 'blood profile, blood bench, @budget, SIMD, hidden clones, and where time goes.'],
  ['ffi', 'FFI & C', 'Declaring C code, extern services, @export, abi.C, library builds and WebAssembly.'],
  ['style', 'Style', 'Everyday Prefer/Avoid idioms, package and file layout, visibility, fluent config.'],
  ['naming', 'Naming', 'Canonical vocabulary, lookup/ownership suffixes, predicates, avoiding stutter.'],
  ['traps', 'Traps', 'Common compiler and runtime traps, CLI refusals, and what Blood does not have yet.'],
]

const catalog = JSON.parse(readFileSync(join(CONTENT, 'events-catalog.json'), 'utf8'))
const moduleIndexPath = join(CONTENT, 'framework', 'modules', 'index.json')
const modules = existsSync(moduleIndexPath) ? JSON.parse(readFileSync(moduleIndexPath, 'utf8')) : []
const moduleById = new Map(modules.map((m) => [m.id, m]))

const pages = []
const sections = []
function addPage(section, p) {
  const page = { ...p, section }
  page.dirs = ['docs', ...page.slug.split('/')]
  page.urlFromRoot = page.dirs.join('/') + '/'
  pages.push(page)
  return page
}

{
  const items = [
    { slug: 'start', title: 'Getting started', blurb: 'Install Blood, write a first test, and see what ships built in.', file: 'content/start.md' },
    { slug: 'agents', title: 'Use Blood with your agent', blurb: 'The skill prompt, offline reference cards and the commands agents call.', file: 'content/agents.md' },
  ]
  sections.push({ name: 'Start', items: items.map((p) => addPage('Start', p)) })
}
{
  const items = [
    { slug: 'framework', title: 'Built-in, not bolted on', blurb: 'What ships inside the framework, and the three rules it follows.', file: 'content/framework/index.md' },
    { slug: 'events', title: 'Events', blurb: 'Everything the framework does emits an event. Anyone who wants to can read them.', file: 'content/framework/events.md' },
    { slug: 'modules', title: 'All built-in modules', blurb: 'Every module, its namespace, and what it does.', file: 'content/framework/modules.md' },
  ]
  const modPages = modules.map((m) =>
    addPage('Framework', {
      slug: `modules/${m.id}`,
      title: m.title,
      blurb: m.blurb,
      file: `content/framework/modules/${m.id}.md`,
      kind: 'module',
      module: m,
    })
  )
  sections.push({ name: 'Framework', items: items.map((p) => addPage('Framework', p)), modules: modPages })
}
{
  const items = guideTopics.map(([id, title, blurb]) => ({
    slug: id,
    title,
    blurb,
    file: `content/guide/${id}.md`,
  }))
  sections.push({ name: 'Language', items: items.map((p) => addPage('Language', p)) })
}
const pageBySlug = new Map(pages.map((p) => [p.slug, p]))
const orderedPages = []
for (const s of sections) {
  for (const it of s.items) orderedPages.push(it)
  if (s.modules) for (const m of s.modules) orderedPages.push(m)
}

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------
function relUrl(fromDirs, toDirs) {
  let i = 0
  while (i < fromDirs.length && i < toDirs.length && fromDirs[i] === toDirs[i]) i++
  const up = fromDirs.length - i
  const down = toDirs.slice(i)
  const parts = [...Array(up).fill('../'), ...down.map((d) => d + '/')]
  return parts.join('') || './'
}
function hrefBetween(fromPage, toSlug) {
  const to = pageBySlug.get(toSlug)
  if (!to) return null
  return relUrl(fromPage.dirs, to.dirs)
}
function prefixFor(dirs) {
  // prefix to reach dist root from a page whose output dir is dirs/index.html
  return '../'.repeat(dirs.length)
}
function asset(prefix, p) {
  return prefix + p
}
function linkToDoc(p, slug, text) {
  const href = hrefBetween(p, slug)
  return href ? `<a href="${href}">${text}</a>` : text
}

// ---------------------------------------------------------------------------
// Inline markdown
// ---------------------------------------------------------------------------
function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function slugify(s) {
  return s
    .toLowerCase()
    .replace(/`([^`]*)`/g, '$1')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
function resolveLink(target, page) {
  let t = target.trim()
  if (!t) return null
  if (/^(https?:|mailto:|tel:)/i.test(t)) return t
  if (t.startsWith('#')) return t
  const [pathPart, anchor] = t.split('#')
  let anchorPart = anchor ? '#' + anchor : ''
  if (pathPart.startsWith('/docs/')) {
    let rest = pathPart.replace(/^\/docs\/?/, '').replace(/\/+$/, '')
    if (rest === '') rest = 'start'
    if (rest === 'modules' || rest === 'framework' || rest === 'events') {
      const to = pageBySlug.get(rest)
      if (to) return hrefBetween(page, rest) + anchorPart
    }
    if (pageBySlug.has(rest)) return hrefBetween(page, rest) + anchorPart
    return null
  }
  if (pathPart.startsWith('/')) return null
  if (pathPart.endsWith('.md')) {
    const base = pathPart.replace(/^.*\//, '').replace(/\.md$/, '')
    const candidates = [base]
    if (moduleById.has(base)) candidates.unshift(`modules/${base}`)
    for (const c of candidates) {
      if (pageBySlug.has(c)) return hrefBetween(page, c) + anchorPart
    }
    // links to READMEs or other repository markdown -> upstream GitHub
    if (base === 'README' || base === 'SKILL') return null
    return null
  }
  return null
}

function inlineMd(text, page) {
  const codeSpans = []
  let s = text.replace(/`([^`]+)`/g, (_, c) => {
    const i = codeSpans.push(`<code>${esc(c)}</code>`) - 1
    return `\u0000${i}\u0000`
  })
  s = esc(s)
  // links [text](target)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, label, target) => {
    const rawTarget = target.replace(/&amp;/g, '&')
    const url = resolveLink(rawTarget, page)
    if (!url) return label
    const ext = /^https?:/i.test(url) ? ' target="_blank" rel="noopener"' : ''
    return `<a href="${esc(url)}"${ext}>${label}</a>`
  })
  // bold then italic
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  s = s.replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  // bare urls
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>)]+)/g, (m, pre, url) => `${pre}<a href="${url}" target="_blank" rel="noopener">${url}</a>`)
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => codeSpans[Number(i)])
  return s
}

// ---------------------------------------------------------------------------
// Blood syntax highlighting
// ---------------------------------------------------------------------------
const KEYWORDS = new Set([
  'pub', 'priv', 'fn', 'struct', 'enum', 'trait', 'impl', 'for', 'in', 'if', 'else', 'match', 'let',
  'mut', 'move', 'return', 'break', 'continue', 'while', 'loop', 'needs', 'fails', 'provide', 'test',
  'assert', 'defer', 'errdefer', 'try', 'catch', 'fail', 'where', 'type', 'view', 'linear', 'namespace',
  'as', 'is', 'from', 'extern', 'export', 'use', 'const', 'service', 'layer', 'bundle', 'default',
  'requires', 'ensures', 'true', 'false', 'and', 'or', 'not', 'self',
])
const PRIMS = new Set(['u8', 'u16', 'u32', 'u64', 'i8', 'i16', 'i32', 'i64', 'f32', 'f64', 'bool', 'str', 'usize', 'isize', 'u128', 'i128', '()'])

function highlightBlood(src) {
  let out = ''
  let i = 0
  const n = src.length
  let lastSig = '' // last significant token kind/value for function-name detection
  const keywordsBeforeName = new Set(['fn'])
  const ident = /[A-Za-z_][A-Za-z0-9_]*/
  const num = /[0-9][0-9a-fA-FxXoObB_.]*/
  while (i < n) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') {
      let j = src.indexOf('\n', i)
      if (j < 0) j = n
      out += `<span class="tk-c">${esc(src.slice(i, j))}</span>`
      i = j
      continue
    }
    if (c === '"') {
      let j = i + 1
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue }
        if (src[j] === '"') { j++; break }
        j++
      }
      out += `<span class="tk-s">${esc(src.slice(i, j))}</span>`
      i = j
      lastSig = 'str'
      continue
    }
    if (c === '@') {
      const m = ident.exec(src.slice(i + 1))
      if (m) {
        out += `<span class="tk-a">${esc('@' + m[0])}</span>`
        i += 1 + m[0].length
        lastSig = 'attr'
        continue
      }
    }
    if (ident.test(c)) {
      const m = ident.exec(src.slice(i))
      const w = m[0]
      let j = i + w.length
      while (j < n && (src[j] === ' ' || src[j] === '\t')) j++
      const nextCh = src[j]
      let cls = ''
      if (KEYWORDS.has(w)) cls = 'tk-k'
      else if (PRIMS.has(w) || /^[A-Z]/.test(w)) cls = 'tk-t'
      else if (lastSig === 'fn' || nextCh === '(') cls = 'tk-f'
      else if (lastSig === 'sig' && /^[A-Z]/.test(w)) cls = 'tk-t'
      out += cls ? `<span class="${cls}">${esc(w)}</span>` : esc(w)
      lastSig = w === 'fn' ? 'fn' : w
      i += w.length
      continue
    }
    if (/[0-9]/.test(c)) {
      const m = num.exec(src.slice(i))
      out += `<span class="tk-n">${esc(m[0])}</span>`
      i += m[0].length
      lastSig = 'num'
      continue
    }
    // whitespace / punctuation
    if (c === '\n') {
      out += '\n'
      i++
      lastSig = ''
      continue
    }
    if (c === ' ' || c === '\t') { out += c; i++; continue }
    out += esc(c)
    i++
  }
  return out
}
function highlightPlain(src, lang) {
  if (lang === 'sh' || lang === 'bash' || lang === 'shell') {
    return src
      .split('\n')
      .map((line) => {
        if (/^\s*#/.test(line)) return `<span class="tk-c">${esc(line)}</span>`
        return esc(line)
      })
      .join('\n')
  }
  return esc(src)
}
function codeBlock(code, lang) {
  const cleanLang = (lang || '').trim().toLowerCase()
  const label = cleanLang || 'text'
  const body = cleanLang === 'blood' || cleanLang === 'rust' ? highlightBlood(code) : highlightPlain(code, cleanLang)
  return `<figure class="code-block"><figcaption class="code-head"><span class="code-lang">${esc(label)}</span><button class="copy-btn" type="button" data-copy aria-label="Copy code">copy</button></figcaption><pre><code class="lang-${esc(label)}">${body}</code></pre></figure>`
}

// ---------------------------------------------------------------------------
// Markdown block parser
// ---------------------------------------------------------------------------
function splitTableRow(line) {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  const cells = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '`') { inCode = !inCode; cur += ch; continue }
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue }
    if (ch === '|' && !inCode) { cells.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

function renderMarkdown(md, page, options = {}) {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const toc = []
  const html = []
  let title = options.title || page.title
  let i = 0
  let firstH1 = true

  const markers = options.markers || {}

  function renderBlocks(start, end, ctxListDepth = 0) {
    let out = ''
    let idx = start
    while (idx < end) {
      const line = lines[idx]
      if (/^\s*$/.test(line)) { idx++; continue }
      // code fence
      const fence = line.match(/^(\s*)```(.*)$/)
      if (fence) {
        const lang = fence[2].trim()
        const buf = []
        idx++
        while (idx < end && !/^\s*```\s*$/.test(lines[idx])) { buf.push(lines[idx]); idx++ }
        idx++ // closing fence
        out += codeBlock(buf.join('\n'), lang)
        continue
      }
      // marker
      const mk = line.trim().match(/^\{\{([A-Z_]+)\}\}$/)
      if (mk && markers[mk[1]]) {
        out += markers[mk[1]]()
        idx++
        continue
      }
      // heading
      const h = line.match(/^(#{1,4})\s+(.*)$/)
      if (h) {
        const level = h[1].length
        const raw = h[2].trim()
        if (level === 1 && firstH1) {
          firstH1 = false
          title = raw
          idx++
          continue
        }
        const id = slugify(raw)
        const textHtml = inlineMd(raw, page)
        if (level === 2 || level === 3) {
          toc.push({ level, id, text: raw.replace(/`/g, '') })
        }
        out += `<h${level} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${textHtml}</h${level}>\n`
        idx++
        continue
      }
      // hr
      if (/^(\s*)(---|\*\*\*|___)(\s*)$/.test(line)) { out += '<hr>\n'; idx++; continue }
      // table
      if (/^\s*\|/.test(line) && idx + 1 < end && /^\s*\|?\s*:?-{2,}:?\s*\|/.test(lines[idx + 1])) {
        const header = splitTableRow(lines[idx])
        idx += 2
        const rows = []
        while (idx < end && /^\s*\|/.test(lines[idx])) { rows.push(splitTableRow(lines[idx])); idx++ }
        out += '<div class="table-wrap"><table><thead><tr>'
        for (const c of header) out += `<th>${inlineMd(c, page)}</th>`
        out += '</tr></thead><tbody>'
        for (const r of rows) {
          out += '<tr>'
          for (let k = 0; k < header.length; k++) out += `<td>${inlineMd(r[k] ?? '', page)}</td>`
          out += '</tr>'
        }
        out += '</tbody></table></div>\n'
        continue
      }
      // blockquote
      if (/^\s*>\s?/.test(line)) {
        const buf = []
        while (idx < end && /^\s*>\s?/.test(lines[idx])) {
          buf.push(lines[idx].replace(/^\s*>\s?/, ''))
          idx++
        }
        const inner = renderInlineMarkdown(buf.join('\n'), page)
        out += `<blockquote>${inner}</blockquote>\n`
        continue
      }
      // list
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        const res = parseList(idx, end)
        out += res.html
        idx = res.next
        continue
      }
      // paragraph
      const buf = []
      while (idx < end) {
        const l = lines[idx]
        if (/^\s*$/.test(l)) break
        if (/^\s*```/.test(l)) break
        if (/^#{1,4}\s+/.test(l)) break
        if (/^\s*\|/.test(l) && idx + 1 < end && /^\s*\|?\s*:?-{2,}:?\s*\|/.test(lines[idx + 1])) break
        if (/^\s*>\s?/.test(l)) break
        if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) break
        if (/^\s*\{\{[A-Z_]+\}\}\s*$/.test(l)) break
        if (/^(\s*)(---|\*\*\*|___)(\s*)$/.test(l)) break
        buf.push(l.trim())
        idx++
      }
      if (buf.length) {
        const textHtml = inlineMd(buf.join(' '), page).replace(/  $/, '<br>')
        out += `<p>${textHtml}</p>\n`
      }
    }
    return out
  }

  function parseList(start, end) {
    const first = lines[start].match(/^(\s*)([-*+]|\d+[.)])\s+/)
    const baseIndent = first[1].length
    const ordered = /\d/.test(first[2])
    const items = []
    let idx = start
    let cur = null
    while (idx < end) {
      const line = lines[idx]
      if (/^\s*$/.test(line)) {
        // blank line: if next non-blank is not indented list continuation, stop
        let j = idx + 1
        while (j < end && /^\s*$/.test(lines[j])) j++
        if (j >= end) { idx = j; break }
        const nextIndent = (lines[j].match(/^(\s*)/) || ['', ''])[1].length
        if (nextIndent > baseIndent && /^\s*([-*+]|\d+[.)])\s+/.test(lines[j])) { idx = j; continue }
        if (nextIndent === baseIndent && /^\s*([-*+]|\d+[.)])\s+/.test(lines[j]) && !/^\s*$/.test(line)) { idx = j; continue }
        break
      }
      const m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/)
      const indent = (line.match(/^(\s*)/) || ['', ''])[1].length
      if (m && indent <= baseIndent + 1) {
        if (cur) items.push(cur)
        cur = { text: m[3], children: [] }
        idx++
        continue
      }
      if (cur && indent > baseIndent + 1) {
        // nested block: collect contiguous indented lines
        const sub = []
        while (idx < end) {
          const l = lines[idx]
          if (/^\s*$/.test(l)) {
            let j = idx + 1
            while (j < end && /^\s*$/.test(lines[j])) j++
            if (j < end && (lines[j].match(/^(\s*)/) || ['', ''])[1].length > baseIndent + 1) { idx = j; continue }
            break
          }
          const ind = (l.match(/^(\s*)/) || ['', ''])[1].length
          if (ind <= baseIndent + 1) break
          sub.push(l)
          idx++
        }
        const dedent = Math.min(...sub.filter((l) => l.trim()).map((l) => l.match(/^(\s*)/)[1].length))
        cur.children.push(sub.map((l) => l.slice(Math.min(dedent, l.length))).join('\n'))
        continue
      }
      // lazy continuation
      if (cur && line.trim() && !/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        cur.text += ' ' + line.trim()
        idx++
        continue
      }
      break
    }
    if (cur) items.push(cur)
    const tag = ordered ? 'ol' : 'ul'
    let html = `<${tag}>\n`
    for (const it of items) {
      html += `<li>${inlineMd(it.text, page)}`
      for (const childMd of it.children) {
        html += renderInlineMarkdown(childMd, page)
      }
      html += '</li>\n'
    }
    html += `</${tag}>\n`
    return { html, next: idx }
  }

  function renderInlineMarkdown(subMd, pg) {
    // parse a fragment with the same block rules by temporarily swapping source
    const savedLines = lines.splice(0, lines.length, ...subMd.split('\n'))
    const savedFirst = firstH1
    firstH1 = false
    const savedTocLen = toc.length
    const inner = renderBlocks(0, lines.length)
    lines.splice(0, lines.length, ...savedLines)
    firstH1 = savedFirst
    if (toc.length > savedTocLen) toc.splice(savedTocLen)
    return inner
  }

  const body = renderBlocks(0, lines.length)
  const plain = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#>*_|\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return { html: body, toc, title, plain }
}

// ---------------------------------------------------------------------------
// Generated blocks
// ---------------------------------------------------------------------------
function moduleGroupsHtml(page) {
  const groups = new Map()
  for (const m of modules) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  let out = '<div class="module-groups">'
  for (const [group, list] of groups) {
    out += `<div class="mg-group"><h3>${esc(group)}</h3><div class="mg-list">`
    for (const m of list) {
      out += `<a class="mg-card" href="${hrefBetween(page, `modules/${m.id}`)}"><span class="mg-title">${esc(m.title)}</span><span class="mg-ns">${esc(m.ns)}</span></a>`
    }
    out += '</div></div>'
  }
  out += '</div>'
  return out
}

function moduleIndexHtml(page) {
  const groups = new Map()
  for (const m of modules) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  let out = ''
  for (const [group, list] of groups) {
    out += `<h2 id="group-${slugify(group)}">${esc(group)}</h2><div class="table-wrap"><table class="module-table"><thead><tr><th>Module</th><th>Namespace</th><th>What it does</th></tr></thead><tbody>`
    for (const m of list) {
      out += `<tr><td><a href="${hrefBetween(page, `modules/${m.id}`)}"><strong>${esc(m.title)}</strong></a></td><td><code>${esc(m.ns)}</code></td><td>${esc(m.blurb)}</td></tr>`
    }
    out += '</tbody></table></div>'
  }
  return out
}

function eventCatalogHtml() {
  let out = '<div class="event-catalog">'
  for (const mod of catalog.modules) {
    out += `<div class="ev-module"><h3 id="ev-${mod.id}">${esc(mod.title)} <span class="ev-ns">${esc(mod.ns)}</span></h3><ul class="ev-list">`
    for (const ev of mod.events) {
      out += `<li><code>agora:${mod.id}:${ev.name}</code><span class="ev-desc">${esc(ev.desc)}</span><span class="lvl lvl-${ev.level}">${ev.level}</span></li>`
    }
    out += '</ul></div>'
  }
  out += '</div>'
  return out
}

function frameworkDiagramHtml() {
  const groupColors = {
    'Core': 'g-core', 'Resilience & state': 'g-state', 'Web': 'g-web', 'Security': 'g-sec',
    'Observability': 'g-obs', 'Product': 'g-prod', 'Realtime': 'g-rt', 'Agent': 'g-agent', 'Ops': 'g-ops',
  }
  const groups = new Map()
  for (const m of modules) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  let chips = ''
  for (const [group, list] of groups) {
    chips += `<div class="fd-group ${groupColors[group] || ''}"><span class="fd-group-name">${esc(group)}</span><div class="fd-chips">`
    for (const m of list) chips += `<span class="fd-chip">${esc(m.title)}</span>`
    chips += '</div></div>'
  }
  return `<figure class="framework-diagram" aria-label="Framework architecture: modules emit events to the bus, readers subscribe to it">
  <div class="fd-col fd-left">
    <div class="fd-label">Built-in modules</div>
    <div class="fd-modules">${chips}</div>
  </div>
  <div class="fd-arrow" aria-hidden="true"><span>emit</span>&rarr;</div>
  <div class="fd-col fd-mid">
    <div class="fd-bus">
      <div class="fd-bus-kicker">the core</div>
      <div class="fd-bus-title">EVENT BUS</div>
      <code>agora:&lt;module&gt;:&lt;event&gt;</code>
      <div class="fd-bus-pulse" aria-hidden="true"></div>
    </div>
    <div class="fd-readers">
      <div class="fd-label">Readers &mdash; anyone can subscribe</div>
      <div class="fd-reader-row"><span>Diagnostics</span><span>Telescope</span><span>Audit handler</span><span>Metrics</span><span>Your code</span></div>
    </div>
  </div>
  <div class="fd-arrow fd-arrow-rev" aria-hidden="true"><span>read</span>&larr;</div>
  <div class="fd-col fd-right">
    <div class="fd-label">Every operation</div>
    <div class="fd-ops">
      <span>request</span><span>hit</span><span>miss</span><span>acquired</span><span>blocked</span>
      <span>evaluated</span><span>decided</span><span>published</span><span>rotated</span><span>step_completed</span>
      <span>charged</span><span>published</span><span>saved</span><span>tool_called</span>
    </div>
    <p class="fd-caption">Events are emitted inside each module when work happens &mdash; not bolted on later.</p>
  </div>
</figure>`
}

// ---------------------------------------------------------------------------
// Page templates
// ---------------------------------------------------------------------------
const FAVICON = 'assets/favicon.svg'
const OG_IMAGE = `${SITE.url}assets/img/card.png`

function head({ title, description, prefix, extra = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#090909">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${SITE.url}${prefix}">
<meta property="og:site_name" content="Blood docs">
<meta name="twitter:image" content="${OG_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${prefix}${FAVICON}">
<link rel="stylesheet" href="${prefix}assets/styles.css">
<script defer src="${prefix}assets/site.js"></script>${extra}
</head>`
}

function topbar(prefix, active = '') {
  const link = (href, label, key) => `<a class="nav-link${active === key ? ' is-active' : ''}" href="${href}">${label}</a>`
  return `<header class="topbar">
  <a class="brand" href="${prefix}" aria-label="Blood home">
    <img class="brand-drop" src="${prefix}assets/img/drop.svg" alt="" width="26" height="26">
    <span class="brand-word">Blood</span>
  </a>
  <nav class="topnav" aria-label="Primary">
    ${link(prefix + 'docs/start/', 'Docs', 'docs')}
    ${link(prefix + 'docs/framework/', 'Framework', 'framework')}
    ${link(prefix + 'docs/events/', 'Events', 'events')}
    ${link(prefix + 'docs/modules/', 'Modules', 'modules')}
  </nav>
  <div class="topbar-right">
    <button class="search-trigger" type="button" data-search-open aria-label="Search documentation">
      <span class="search-trigger-label">Search</span><kbd>/</kbd>
    </button>
    <a class="topbar-icon" href="${SITE.github}" target="_blank" rel="noopener" aria-label="Blood on GitHub" title="GitHub">
      <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
    </a>
    <a class="topbar-icon" href="${SITE.discord}" target="_blank" rel="noopener" aria-label="Blood Discord" title="Discord">
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="M20.32 4.57A19.8 19.8 0 0015.36 3c-.21.38-.46.9-.63 1.31a18.3 18.3 0 00-5.46 0C9.1 3.9 8.85 3.38 8.63 3a19.7 19.7 0 00-4.96 1.57C1.6 8.48.86 12.3 1.23 16.06A19.9 19.9 0 007.3 19.2c.47-.64.89-1.32 1.25-2.03-.69-.26-1.35-.58-1.97-.96l.49-.38a14.2 14.2 0 0012.26 0l.49.38c-.62.38-1.28.7-1.98.96.36.71.78 1.39 1.25 2.03a19.8 19.8 0 006.08-3.14c.43-4.36-.73-8.15-3.05-11.49zM8.3 13.72c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.21 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41zm7.4 0c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.21 0 2.17 1.09 2.15 2.42 0 1.33-.94 2.41-2.15 2.41z"/></svg>
    </a>
    <button class="menu-btn" type="button" data-menu-toggle aria-label="Open documentation menu" aria-expanded="false">
      <span></span><span></span><span></span>
    </button>
  </div>
</header>`
}

function sidebar(prefix, currentSlug) {
  let html = `<nav class="sidebar-nav" aria-label="Documentation">`
  for (const s of sections) {
    html += `<div class="nav-section"><div class="nav-section-title">${esc(s.name)}</div><ul>`
    for (const it of s.items) {
      const active = it.slug === currentSlug
      html += `<li><a class="${active ? 'is-active' : ''}" href="${prefix}${it.urlFromRoot}"${active ? ' aria-current="page"' : ''}>${esc(it.title)}</a></li>`
    }
    if (s.modules) {
      const groups = new Map()
      for (const m of s.modules) {
        const g = m.module.group
        if (!groups.has(g)) groups.set(g, [])
        groups.get(g).push(m)
      }
      for (const [group, list] of groups) {
        html += `<li class="nav-sub-title">${esc(group)}</li>`
        for (const m of list) {
          const active = m.slug === currentSlug
          html += `<li class="nav-sub"><a class="${active ? 'is-active' : ''}" href="${prefix}${m.urlFromRoot}"${active ? ' aria-current="page"' : ''}>${esc(m.title)}</a></li>`
        }
      }
    }
    html += `</ul></div>`
  }
  html += `</nav>`
  return html
}

function pager(prefix, currentSlug) {
  const idx = orderedPages.findIndex((p) => p.slug === currentSlug)
  const prev = idx > 0 ? orderedPages[idx - 1] : null
  const next = idx >= 0 && idx < orderedPages.length - 1 ? orderedPages[idx + 1] : null
  return `<nav class="pager" aria-label="Pages">
    ${prev ? `<a class="pager-prev" href="${prefix}${prev.urlFromRoot}"><span class="pager-dir">&larr; Previous</span><span class="pager-title">${esc(prev.title)}</span></a>` : '<span></span>'}
    ${next ? `<a class="pager-next" href="${prefix}${next.urlFromRoot}"><span class="pager-dir">Next &rarr;</span><span class="pager-title">${esc(next.title)}</span></a>` : '<span></span>'}
  </nav>`
}

function footer(prefix, isDocs) {
  return `<footer class="site-footer${isDocs ? ' site-footer-docs' : ''}">
  <div class="footer-brand">
    <img src="${prefix}assets/img/drop.svg" alt="" width="22" height="22">
    <span>Blood docs</span>
    <span class="footer-dot">&middot;</span>
    <span class="footer-muted">a companion documentation site following the official <a href="https://blood-lang.org/" target="_blank" rel="noopener">blood-lang.org</a> and the Blood videos.</span>
  </div>
  <div class="footer-links">
    <a href="${SITE.github}" target="_blank" rel="noopener">GitHub</a>
    <a href="${SITE.discord}" target="_blank" rel="noopener">Discord</a>
    <a href="https://blood-lang.org/" target="_blank" rel="noopener">blood-lang.org</a>
    <a href="${SITE.repo}" target="_blank" rel="noopener">edit this site</a>
  </div>
</footer>`
}

function docsTemplate(page, rendered) {
  const prefix = prefixFor(page.dirs)
  const isMod = page.kind === 'module'
  const modBanner = isMod
    ? `<div class="module-banner"><span class="badge badge-red">Built-in module</span><a href="${hrefBetween(page, 'modules')}">All modules</a><span class="ns">${esc(page.module.ns)}</span></div>`
    : ''
  const tocHtml = rendered.toc.length
    ? `<aside class="toc" aria-label="On this page"><div class="toc-title">On this page</div><ul>${rendered.toc.map((t) => `<li class="toc-l${t.level}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ul></aside>`
    : `<aside class="toc" aria-hidden="true"></aside>`
  const editUrl = `${SITE.repo}/blob/main/${page.file}`
  const body = `${topbar(prefix, page.slug === 'framework' ? 'framework' : page.slug === 'events' ? 'events' : page.slug === 'modules' ? 'modules' : 'docs')}
<a class="skip" href="#content">Skip to content</a>
<div class="docs-shell">
  <div class="sidebar-backdrop" data-menu-close></div>
  <aside class="sidebar" id="sidebar" aria-label="Docs navigation">
    ${sidebar(prefix, page.slug)}
    <div class="sidebar-foot"><span class="badge badge-red">pre-alpha</span><span>toolchain 0.0.19</span></div>
  </aside>
  <main class="doc" id="content">
    <div class="doc-crumbs"><span>${esc(page.section)}</span><span class="sep">/</span><span>${esc(page.title)}</span></div>
    ${modBanner}
    <article class="prose">
      <h1>${esc(rendered.title)}</h1>
      ${rendered.html}
    </article>
    <div class="doc-actions">
      <a class="edit-link" href="${editUrl}" target="_blank" rel="noopener">Edit this page on GitHub</a>
    </div>
    ${pager(prefix, page.slug)}
    ${footer(prefix, true)}
  </main>
  ${tocHtml}
</div>
<div class="search-modal" data-search-modal hidden>
  <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search documentation">
    <div class="search-input-row">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6.5 1a5.5 5.5 0 104.05 9.02l3.72 3.71.97-.97-3.71-3.72A5.5 5.5 0 006.5 1zm0 1.4a4.1 4.1 0 110 8.2 4.1 4.1 0 010-8.2z"/></svg>
      <input type="search" placeholder="Search the docs&hellip;" data-search-input autocomplete="off" spellcheck="false" aria-label="Search the docs">
      <kbd>esc</kbd>
    </div>
    <div class="search-results" data-search-results></div>
  </div>
</div>`
  return `${head({ title: `${page.title} — Blood docs`, description: page.blurb || SITE.description, prefix })}<body class="docs" data-root="${prefix}">
${body}
</body>
</html>`
}

// ---------------------------------------------------------------------------
// Landing page
// ---------------------------------------------------------------------------
function statCard(value, unit, label, sub) {
  return `<div class="stat-card reveal"><div class="stat-value">${value}${unit ? `<span class="stat-unit">${unit}</span>` : ''}</div><div class="stat-label">${label}</div><div class="stat-sub">${sub}</div></div>`
}

function featureCard(title, tag, body, code, extraClass = '') {
  const codeHtml = code ? codeBlock(code.code, code.lang || 'blood') : ''
  return `<article class="feat-card reveal ${extraClass}">
    <div class="feat-top"><span class="feat-tag">${esc(tag)}</span><h3>${esc(title)}</h3></div>
    <div class="feat-body">${body}</div>
    ${codeHtml}
  </article>`
}

function landingHtml() {
  const prefix = ''
  const moduleChips = modules
    .map((m) => `<a class="mod-chip" href="docs/modules/${m.id}/" data-module="${m.id}">${esc(m.title)}</a>`)
    .join('')
  const totalEvents = catalog.modules.reduce((a, m) => a + m.events.length, 0)

  const docCards = [
    ['Language', 'The whole language on one card: syntax, types, ownership, traits, generics, loops.', 'docs/language/'],
    ['Ownership & memory', 'No lifetime annotations. The compiler tracks where every view came from.', 'docs/ownership/'],
    ['Effects & errors', 'needs, fails, provide, ? and ??, try/catch, defer and errdefer.', 'docs/effects/'],
    ['Testing & verification', 'Property tests that shrink, model checking that proves, blood test flags.', 'docs/testing/'],
    ['Events', 'Everything the framework does emits an event. Anyone who wants to can read them.', 'docs/events/'],
    ['Built-in modules', `All ${modules.length} modules that ship inside the framework, from cache to durable workflows.`, 'docs/modules/'],
  ]
    .map(([t, d, href]) => `<a class="doc-card reveal" href="${href}"><span class="doc-card-arrow" aria-hidden="true">&nearr;</span><h3>${esc(t)}</h3><p>${esc(d)}</p></a>`)
    .join('')

  const body = `${topbar(prefix, '')}

<main id="main">
<section class="hero" aria-labelledby="hero-title">
  <div class="hero-bg" aria-hidden="true">
    <div class="hero-glow"></div>
    <div class="hero-scan"></div>
    <div class="hero-grid"></div>
  </div>
  <div class="hero-inner">
    <div class="hero-copy">
      <div class="hero-kicker"><span class="pulse-dot"></span> early pre-alpha <span class="sep">/</span> toolchain 0.0.19 <span class="sep">/</span> 2027: the year of the blood</div>
      <h1 class="hero-title" id="hero-title"><span class="hero-title-text" data-text="BLOOD">BLOOD</span></h1>
      <p class="hero-tagline">a <em>stupidly fast</em> language for building <span class="uline">anything</span>.</p>
      <p class="hero-meta">memory-safe <span>&middot;</span> typed effects <span>&middot;</span> built-in verification <span>&middot;</span> no garbage collector <span>&middot;</span> native UI <span>&middot;</span> a framework that emits events for <em>everything</em></p>
      <div class="hero-cta">
        <a class="btn btn-red" href="docs/start/">Get started <span aria-hidden="true">&rarr;</span></a>
        <a class="btn btn-ghost" href="docs/framework/">Explore the framework</a>
      </div>
      <div class="install-box">
        <span class="install-prompt" aria-hidden="true">$</span>
        <code>curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh &amp;&amp; sh install.sh</code>
        <button class="copy-btn copy-btn-inline" type="button" data-copy-text="curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh" aria-label="Copy install command">copy</button>
      </div>
      <div class="hero-note">or paste into your agent: <code>Set up Blood from https://github.com/anomalyco/blood and read its skill.</code></div>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="hero-stage">
        <div class="hero-ring hero-ring-a"></div>
        <div class="hero-ring hero-ring-b"></div>
        <div class="hero-year"><span>2027</span><small>the year of the blood</small></div>
        <img class="hero-mascot" src="assets/img/mascot.svg" alt="" width="360" height="420">
        <a class="hero-vhs" href="#reel" aria-label="Skip to the 2027 reel">PLAY &nbsp;&#9654;</a>
        <div class="hero-rec"><span class="rec-dot"></span> REC</div>
      </div>
    </div>
  </div>
  <div class="hero-eventbar" aria-label="Live framework events">
    <div class="eventbar-head"><span class="ev-dot"></span><span>framework bus</span><span class="ev-sep">/</span><span>agora:&lt;module&gt;:&lt;event&gt;</span><span class="ev-sep">/</span><span data-event-counter>0 events read</span></div>
    <div class="eventbar-feed" data-hero-feed aria-hidden="true"></div>
  </div>
</section>

<div class="ticker" aria-hidden="true">
  <div class="ticker-track">
    ${'<span>stupidly fast</span><span class="t-star">&#10022;</span><span>memory-safe</span><span class="t-star">&#10022;</span><span>typed effects</span><span class="t-star">&#10022;</span><span>built-in verification</span><span class="t-star">&#10022;</span><span>no garbage collector</span><span class="t-star">&#10022;</span><span>native UI</span><span class="t-star">&#10022;</span><span>built-in framework</span><span class="t-star">&#10022;</span><span>every operation emits an event</span><span class="t-star">&#10022;</span>'.repeat(3)}
  </div>
</div>

<section class="section section-speed" id="speed">
  <div class="section-head reveal">
    <span class="section-kicker">01 / really fast</span>
    <h2>Speed is a feature. <em>Until it isn't.</em></h2>
    <p>Blood compiles to native code and WebAssembly, reuses type checks on incremental edits, and checks ownership without a garbage collector. No hidden clones, no surprise pauses.</p>
  </div>
  <div class="stats-grid">
    ${statCard('2.37', '&times;', 'faster than ripgrep 14', 'regex search through a 50&nbsp;MB log: 36.3&nbsp;ms vs 86.2&nbsp;ms')}
    ${statCard('2.09', '&times;', 'faster on source code', 'searching words: 34.8&nbsp;ms vs 72.7&nbsp;ms')}
    ${statCard('150', 'ms', "Blood's own incremental check", 'a one-line edit in a 3.6&nbsp;million line codebase')}
    ${statCard('0', '', 'garbage collector', 'and zero unsafe: safe code loads 32 bytes at once with no extra bounds check')}
  </div>
  <div class="bars reveal" aria-label="50 MB log regex benchmark">
    <div class="bar-row"><span class="bar-name">Blood</span><div class="bar-track"><div class="bar-fill bar-fill-blood" style="--w: 42%"></div></div><span class="bar-val">36.3 ms</span></div>
    <div class="bar-row"><span class="bar-name">ripgrep 14</span><div class="bar-track"><div class="bar-fill bar-fill-other" style="--w: 100%"></div></div><span class="bar-val">86.2 ms</span></div>
    <div class="bars-note">50 MB log, regex &middot; <a href="https://github.com/anomalyco/blood-benchmarks" target="_blank" rel="noopener">full results on GitHub</a></div>
  </div>
</section>

<section class="section section-framework" id="framework">
  <div class="section-head reveal">
    <span class="section-kicker">02 / the framework</span>
    <h2>Built-in, <em>not bolted on.</em></h2>
    <p>No plugin hunt, no glue packages. Cache, locks, rate limits, sessions, flags, authorization, config, durable workflows, payments, media and CMS are part of the framework — and the framework emits an event for <strong>everything</strong> it does.</p>
  </div>
  <div class="fw-rules reveal">
    <div class="fw-rule"><span class="fw-num">01</span><h3>Events are the core</h3><p>Every module publishes typed events on one bus, right from its own code path. A cache hit, a lock taken, a route matched, a policy decision, a workflow step — all of it goes on the wire as <code>agora:&lt;module&gt;:&lt;event&gt;</code>.</p></div>
    <div class="fw-rule"><span class="fw-num">02</span><h3>Anyone can read them</h3><p>There is no privileged observer. Diagnostics, Telescope, your audit log, a metrics exporter and a test double are all just <code>Handler</code>s subscribing to the same bus, with the same envelope and filters.</p></div>
    <div class="fw-rule"><span class="fw-num">03</span><h3>Deterministic by construction</h3><p>Synchronous cores, explicit <code>now_ms: u64</code> clocks, caller-supplied randomness and in-memory stores behind traits. The same inputs produce the same events, every time.</p></div>
  </div>

  <div class="fw-explorer reveal" data-explorer>
    <div class="fw-explorer-head">
      <div>
        <span class="panel-kicker">read the stream</span>
        <h3>Pick a module. Watch it talk.</h3>
      </div>
      <div class="fw-explorer-stat"><strong>${totalEvents}</strong><span>events across ${catalog.modules.length} event namespaces</span></div>
    </div>
    <div class="fw-explorer-grid">
      <div class="fw-module-list" data-explorer-list role="tablist" aria-label="Framework modules"></div>
      <div class="fw-terminal">
        <div class="term-head"><span class="term-dots"><i></i><i></i><i></i></span><span class="term-title" data-explorer-title>framework &middot; event bus</span><button class="copy-btn" type="button" data-explorer-copy>copy code</button></div>
        <div class="term-feed" data-explorer-feed></div>
        <pre class="term-code" data-explorer-code></pre>
      </div>
    </div>
  </div>

  <div class="fw-modules-strip reveal">
    <div class="fw-strip-head"><h3>${modules.length} modules ship inside the framework</h3><a href="docs/modules/">Read the reference <span aria-hidden="true">&rarr;</span></a></div>
    <div class="mod-chips">${moduleChips}</div>
  </div>
</section>

<section class="section section-features" id="features">
  <div class="section-head reveal">
    <span class="section-kicker">03 / the language</span>
    <h2>Small language. <em>Sharp edges where they help.</em></h2>
    <p>Blood fits on a reference card and still gives you effects, verification, compile-time metaprogramming, native UI and structured concurrency.</p>
  </div>
  <div class="feat-grid">
    ${featureCard('Typed effects', 'needs / fails / provide', 'A function lists the services it uses. <code>provide</code> chooses which ones it gets, so a test can replace the clock or the file system. The compiler resolves it at compile time — no runtime container.', { code: `fn save_note(path: str, body: [u8]) -> u64\n    needs { std.sys.Fs, std.sys.Clock }\n    fails { std.sys.IoError } {\n    let ts = std.sys.Clock.now()\n    std.sys.Fs.write_atomic(path, body)?\n    ts\n}\n\ntest "a note is saved" {\n    provide { std.sys.MemFs, std.sys.Clock.Fixed } {\n        assert save_note("a.txt", b"hi")? == 0\n    }\n}` })}
    ${featureCard('Property tests that shrink', 'testing', 'Tests run on random inputs. When one fails, the runner looks for a smaller input that still fails and prints a <code>--replay</code> token.', { code: `fn page_count(rows: u64) -> u64 { rows / 25 }\n\ntest "all rows fit on the pages" (seed: u64, mut random: std.Tape) {\n    let rows = random.pick(1000)\n    assert page_count(rows) * 25 >= rows\n}\n\n// shrinks 535 rows to 1 row` })}
    ${featureCard('Model checking', 'verify', 'The checker explores every state a finite model can reach. If a rule breaks, it shows the shortest path there — and can replay it.', { code: `test "both doors must never be open together" {\n    let lock = Airlock { interlock: false }\n    let model = verify.spec<Airlock, State, Action>(lock)\n    let report = model.try_explore(.{ name: "airlock" })\n    assert report.verdict is verify.Proof.Proved { .. }\n}` })}
    ${featureCard('No lifetime annotations', 'ownership', 'The compiler checks that a borrowed view can\u2019t outlive the value it borrows. One writer or many readers, views tracked by origin, and an explicit clone ladder.', { code: `// Blood: no <'\''a> anywhere\nfn longer(x: str, y: str) -> view str {\n    if x.len() >= y.len() { x } else { y }\n}` })}
    ${featureCard('Structured concurrency', 'tasks', 'Run tasks together, race them and cancel the rest. A scope waits for every task to finish, including cleanup after cancellation.', { code: `let hit = race_ok {\n    fetch(.East)?,\n    fetch(.Eu)?,\n    fetch(.West)?,\n    fetch(.Asia)?,\n}\n// returns .Eu; the others are cancelled and joined` })}
    ${featureCard('Metaprogramming with @derive', '@derive', 'A derive calls a Blood function to generate code at compile time: JSON, CLI flags, SoA layouts, HTTP bindings. No separate macro language.', { code: `@derive(std.Json)\npub struct Observation {\n    @std.Json(rename: "target")\n    name: str,\n    @std.Json(omit_empty: true)\n    crater: Option<str>,\n}` })}
    ${featureCard('Refinement types', 'where', 'A type can limit the values it accepts. The compiler rejects a literal outside the limit; <code>.check</code> validates input at runtime.', { code: `type Month = u8 where self >= 1 && self <= 12\n\nfn quarter(m: Month) -> str {\n    match m {\n        1 | 2 | 3 => "Q1"\n        4 | 5 | 6 => "Q2"\n        7 | 8 | 9 => "Q3"\n        10 | 11 | 12 => "Q4"\n    }\n}` })}
    ${featureCard('Native UI & WebAssembly', 'pkg/ui', 'Build native apps in Blood. The same code runs on macOS, Linux and in the browser, with a cell-based terminal UI in <code>pkg/tui</code> too.', { code: `fn on(mut s: State, move msg: Msg, mut cmds: ui.Cmds<Msg>) {\n    match msg {\n        .Toggle(i) => {\n            let bit = 1u8 << (i % 8u64).to_u8()\n            s.rows[s.beat][i / 8u64] ^= bit\n        }\n        .Tempo(bpm) => s.bpm =\n            std.num.clamp<u64>(bpm, 60u64, 180u64),\n        .Play => s.playing = !s.playing,\n        .Frame => { /* request next frame */ }\n    }\n}` })}
  </div>
</section>

<section class="section-cinema" id="reel" aria-labelledby="cinema-title">
  <div class="cinema-bg" aria-hidden="true"></div>
  <div class="cinema-inner">
    <div class="cinema-kicker reveal">fast to iterate on</div>
    <p class="cinema-line cinema-serif reveal" id="cinema-title">2027 <span class="cinema-dash">&mdash;</span> <em>the year of the</em></p>
    <p class="cinema-blood reveal" data-text="BLOOD">BLOOD</p>
    <div class="cinema-cols reveal">
      <div><span>ONE BILLION ROWS</span><span>150 MS</span></div>
      <div><span>BLOOD'S OWN</span><span>0 EXECUTED &middot; CACHED</span></div>
      <div><span>POINT YOUR AGENT</span><span>BUILT-IN EVERYTHING</span></div>
    </div>
  </div>
</section>

<section class="section section-docs" id="docs">
  <div class="section-head reveal">
    <span class="section-kicker">04 / read the docs</span>
    <h2>Everything on one card. <em>Then the next card.</em></h2>
    <p>The language cards are the ones built into the <code>blood</code> binary with <code>blood guide</code>, synced here. The framework pages document every built-in module.</p>
  </div>
  <div class="doc-cards">${docCards}</div>
  <div class="cta-final reveal">
    <div class="cta-copy">
      <span class="section-kicker">start now</span>
      <h2>Open a terminal.<br><em>Say hello to Blood.</em></h2>
      <div class="cta-install">
        <pre><code><span class="c-prompt">$</span> blood new hello &amp;&amp; cd hello
<span class="c-prompt">$</span> blood test
<span class="c-prompt">$</span> blood run</code></pre>
        <button class="copy-btn" type="button" data-copy-text="blood new hello && cd hello && blood test && blood run" aria-label="Copy quickstart command">copy</button>
      </div>
      <div class="hero-cta">
        <a class="btn btn-red" href="docs/start/">Getting started <span aria-hidden="true">&rarr;</span></a>
        <a class="btn btn-ghost" href="docs/events/">Read about events</a>
      </div>
    </div>
    <div class="cta-art" aria-hidden="true">
      <img src="assets/img/mascot.svg" alt="" width="260" height="300">
    </div>
  </div>
</section>
</main>

${footer(prefix, false)}
<script>window.__EVENTS__ = ${JSON.stringify({ modules: catalog.modules.map((m) => ({ id: m.id, title: m.title, ns: m.ns, events: m.events })) }).replace(/</g, '\\u003c')};</script>
<div class="search-modal" data-search-modal hidden>
  <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search documentation">
    <div class="search-input-row">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6.5 1a5.5 5.5 0 104.05 9.02l3.72 3.71.97-.97-3.71-3.72A5.5 5.5 0 006.5 1zm0 1.4a4.1 4.1 0 110 8.2 4.1 4.1 0 010-8.2z"/></svg>
      <input type="search" placeholder="Search the docs&hellip;" data-search-input autocomplete="off" spellcheck="false" aria-label="Search the docs">
      <kbd>esc</kbd>
    </div>
    <div class="search-results" data-search-results></div>
  </div>
</div>
`
  return `${head({ title: SITE.title, description: SITE.description, prefix })}<body class="landing" data-root="./">
<a class="skip" href="#main">Skip to content</a>
${body}
</body>
</html>`
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'assets'), { recursive: true })
cpSync(join(ROOT, 'assets'), join(OUT, 'assets'), { recursive: true })

const searchIndex = []
const pageMakers = {
  EVENT_CATALOG: () => eventCatalogHtml(),
  MODULE_INDEX: (page) => moduleIndexHtml(page),
  MODULE_GROUPS: (page) => moduleGroupsHtml(page),
  FRAMEWORK_DIAGRAM: () => frameworkDiagramHtml(),
}

for (const page of pages) {
  const src = join(ROOT, page.file)
  if (!existsSync(src)) {
    console.warn('skipping missing content:', page.file)
    continue
  }
  const md = readFileSync(src, 'utf8')
  const rendered = renderMarkdown(md, page, {
    title: page.title,
    markers: {
      EVENT_CATALOG: pageMakers.EVENT_CATALOG,
      MODULE_INDEX: () => pageMakers.MODULE_INDEX(page),
      MODULE_GROUPS: () => pageMakers.MODULE_GROUPS(page),
      FRAMEWORK_DIAGRAM: pageMakers.FRAMEWORK_DIAGRAM,
    },
  })
  const html = docsTemplate(page, rendered)
  const outDir = join(OUT, ...page.dirs)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'index.html'), html)
  searchIndex.push({
    slug: page.slug,
    url: page.urlFromRoot,
    title: page.title,
    section: page.section,
    blurb: page.blurb || '',
    headings: rendered.toc.map((t) => t.text),
    text: rendered.plain.slice(0, 3000),
  })
}

// docs index redirects to /docs/start/
mkdirSync(join(OUT, 'docs'), { recursive: true })
writeFileSync(
  join(OUT, 'docs', 'index.html'),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=start/"><link rel="canonical" href="start/"><title>Blood docs</title></head><body><p>Redirecting to <a href="start/">Getting started</a>&hellip;</p></body></html>`
)

// landing page
writeFileSync(join(OUT, 'index.html'), landingHtml())

// 404
writeFileSync(
  join(OUT, '404.html'),
  `${head({ title: '404 — Blood docs', description: 'Lost in the bloodstream.', prefix: '' })}<body class="docs" data-root="">
${topbar('./', '')}
<main class="notfound">
  <div class="nf-code">404</div>
  <h1>Dead end in the bloodstream.</h1>
  <p>That page is not here. Try the docs, or search them with <kbd>/</kbd>.</p>
  <div class="hero-cta"><a class="btn btn-red" href="docs/start/">Getting started</a><a class="btn btn-ghost" href="docs/">Documentation</a></div>
</main>
${footer('./', true)}
<div class="search-modal" data-search-modal hidden><div class="search-panel" role="dialog" aria-modal="true" aria-label="Search documentation"><div class="search-input-row"><input type="search" placeholder="Search the docs&hellip;" data-search-input aria-label="Search the docs"><kbd>esc</kbd></div><div class="search-results" data-search-results></div></div></div>
</body></html>`
)

// client assets: search index + sitemap + llms.txt
writeFileSync(join(OUT, 'assets', 'search-index.js'), `window.__SEARCH_INDEX__ = ${JSON.stringify(searchIndex)};\n`)
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${orderedPages
  .filter((p) => existsSync(join(ROOT, p.file)))
  .map((p) => `  <url><loc>${SITE.url}${p.urlFromRoot}</loc></url>`)
  .join('\n')}\n</urlset>\n`
writeFileSync(join(OUT, 'sitemap.xml'), sitemap)
writeFileSync(
  join(OUT, 'llms.txt'),
  `# Blood docs\n\n> Companion documentation for Blood, a stupidly fast language for building anything (blood-lang.org).\n\nThe framework's events and libraries are built in: every module emits events on one bus, and anyone can read them.\n\n## Pages\n\n${orderedPages
    .filter((p) => existsSync(join(ROOT, p.file)))
    .map((p) => `- [${p.title}](./${p.urlFromRoot}): ${p.blurb || ''}`)
    .join('\n')}\n`
)
writeFileSync(join(OUT, '.nojekyll'), '')

console.log(`built ${pages.filter((p) => existsSync(join(ROOT, p.file))).length} docs pages, ${modules.length} modules, ${catalog.modules.length} event namespaces -> dist/`)
