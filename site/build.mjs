#!/usr/bin/env node
// Static site generator for the Artery site (landing + framework docs). No dependencies.
// Usage: node site/build.mjs   -> writes site/dist/
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { landingBody } from './landing.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const OUT = join(ROOT, 'dist')
const CONTENT = join(ROOT, 'content')

const SITE = {
  name: 'Artery',
  title: 'Artery: the batteries-included framework for Blood',
  description: 'Artery is a batteries-included framework for the Blood programming language: ORM, login, pages in React, files, jobs, payments and more, built in.',
  github: 'https://github.com/anomalyco/blood',
  discord: 'https://discord.gg/blood-lang',
  repo: 'https://github.com/DavideCarvalho/artery',
  url: 'https://davidecarvalho.github.io/artery/',
}

// ---------------------------------------------------------------------------
// Content model
// ---------------------------------------------------------------------------
const catalog = JSON.parse(readFileSync(join(CONTENT, 'events-catalog.json'), 'utf8'))
const moduleIndexPath = join(CONTENT, 'framework', 'modules', 'index.json')
const modules = existsSync(moduleIndexPath) ? JSON.parse(readFileSync(moduleIndexPath, 'utf8')) : []
// The others are parts of these: a database, a provider, a building block.
const wholes = modules.filter((m) => !m.of)
const libraries = wholes.filter((m) => m.library)
const LIBRARY_NAMES = libraries.map((m) => m.title).join(', ')
const tour = JSON.parse(readFileSync(join(CONTENT, 'tour.json'), 'utf8'))
const FILM = join(ROOT, 'assets', 'video', 'artery-launch.mp4')
const film = existsSync(FILM) ? JSON.parse(readFileSync(join(CONTENT, 'film.json'), 'utf8')) : null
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
    { slug: 'start', title: 'Getting started', seoTitle: 'Getting started with Artery and Blood', description: 'Install Artery, start an app with login, jobs and a dashboard, add a model with its routes, change a table and put it on a server. For Blood 0.0.22.', blurb: 'Install Blood, clone Artery, and run the whole test suite.', file: 'content/start.md' },
  ]
  sections.push({ name: 'Start', items: items.map((p) => addPage('Start', p)) })
}
{
  const items = [
    { slug: 'framework', title: 'What is Artery?', seoTitle: 'What is Artery? The framework for Blood', description: `How Artery, the framework for the Blood programming language, is put together: what it does, its libraries and one configuration that links them.`, blurb: 'The framework for Blood: what ships built in, and the three rules it follows.', file: 'content/framework/index.md' },
    { slug: 'events', title: 'Events', seoTitle: 'Event bus for Blood: channels, handlers and spans', description: 'The Artery event bus for Blood: event envelopes, typed handlers, subscriptions, spans, recording and replay, plus the channel catalog for every module.', blurb: 'Everything Artery does emits an event. Anyone who wants to can read them.', file: 'content/framework/events.md' },
    { slug: 'modules', title: 'Everything in Artery', seoTitle: 'The Artery framework for Blood, and its libraries', description: `What the Artery framework does for a Blood app, and the libraries that come with it: ${LIBRARY_NAMES}.`, blurb: 'What the framework does, and the libraries that come with it.', file: 'content/framework/modules.md' },
  ]
  const modPages = modules.map((m) =>
    addPage('Framework', {
      slug: `modules/${m.id}`,
      title: m.title,
      blurb: m.blurb,
      file: `content/framework/modules/${m.id}.md`,
      seoTitle: `${m.title} for Blood (${m.ns})`,
      description: `${m.blurb} API reference for ${m.ns}, built into Artery, the framework for the Blood programming language.`,
      kind: 'module',
      module: m,
    })
  )
  const own = (p) => p.module.group !== 'Libraries'
  sections.push({ name: 'Framework', items: items.map((p) => addPage('Framework', p)), modules: modPages.filter(own) })
  sections.push({ name: 'Libraries', items: [], modules: modPages.filter((p) => !own(p)) })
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
  const usedIds = new Map()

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
        out += markers[mk[1]](toc)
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
        const baseId = slugify(raw)
        const seen = usedIds.get(baseId) || 0
        usedIds.set(baseId, seen + 1)
        const id = seen ? `${baseId}-${seen + 1}` : baseId
        const textHtml = inlineMd(raw, page)
        if (level === 2 || level === 3) {
          toc.push({ level, id, text: raw.replace(/`/g, '') })
        }
        out += `<h${level} id="${id}">${textHtml}<a class="anchor" href="#${id}" aria-label="Link to this section"></a></h${level}>\n`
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
      // wrapped item text: indented, directly below the item, not a block of its own
      if (cur && !m && !cur.children.length && indent > baseIndent && lines[idx - 1].trim() && !/^\s*(```|>|\|)/.test(line)) {
        cur.text += ' ' + line.trim()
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
  for (const m of wholes) {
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

/** What a module is made of, at the top of its page. A part says whose it is. */
function partsHtml(page) {
  const m = page.module
  const link = (x) => `<a href="${hrefBetween(page, `modules/${x.id}`)}">`
  if (m.of) return `<p>A part of ${link(moduleById.get(m.of))}${esc(moduleById.get(m.of).title)}</a>.</p>`
  const parts = modules.filter((x) => x.of === m.id)
  if (!parts.length) return ''
  return `<div class="prose"><ul class="module-rows module-parts" aria-label="Parts of ${esc(m.title)}">${parts.map((x) => `<li>${link(x)}<span class="mr-title">${esc(x.title)}</span><span class="mr-blurb">${esc(x.blurb)}</span><span class="mr-ns">${esc(x.ns)}</span></a></li>`).join('')}</ul></div>`
}

function moduleIndexHtml(page, toc) {
  const groups = new Map()
  for (const m of wholes) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  let out = ''
  for (const [group, list] of groups) {
    const id = `group-${slugify(group)}`
    toc.push({ level: 2, id, text: group })
    out += `<h2 id="${id}">${esc(group)}</h2><ul class="module-rows">`
    for (const m of modules.filter((m) => m.group === group)) {
      out += `<li${m.of ? ' class="mr-part"' : ''}><a href="${hrefBetween(page, `modules/${m.id}`)}"><span class="mr-title">${esc(m.title)}</span><span class="mr-blurb">${esc(m.blurb)}</span><span class="mr-ns">${esc(m.ns)}</span></a></li>`
    }
    out += '</ul>'
  }
  return out
}

function eventRows(mod) {
  let out = '<ul class="ev-list">'
  for (const ev of mod.events) {
    out += `<li><code>artery:${mod.id}:${ev.name}</code><span class="ev-desc">${esc(ev.desc)}</span><span class="lvl lvl-${ev.level}">${ev.level}</span></li>`
  }
  return out + '</ul>'
}

function eventCatalogHtml() {
  let out = '<nav class="ev-jump" aria-label="Jump to a module">'
  for (const mod of catalog.modules) out += `<a href="#ev-${mod.id}">${esc(mod.title)}</a>`
  out += '</nav><div class="event-catalog">'
  for (const mod of catalog.modules) {
    out += `<section class="ev-module"><h3 id="ev-${mod.id}">${esc(mod.title)} <span class="ev-ns">${esc(mod.ns)}</span></h3>${eventRows(mod)}</section>`
  }
  return out + '</div>'
}

function moduleEventsHtml(page, toc) {
  const mod = catalog.modules.find((m) => m.id === page.module.id)
  if (!mod) return ''
  toc.push({ level: 2, id: 'event-channels', text: 'Event channels' })
  return `<h2 id="event-channels">Event channels<a class="anchor" href="#event-channels" aria-label="Link to this section"></a></h2>
<p>What this module publishes to <a href="${hrefBetween(page, 'events')}">whoever is listening</a>.</p>
${eventRows(mod)}`
}

function frameworkDiagramHtml() {
  const groups = new Map()
  for (const m of modules) {
    if (!groups.has(m.group)) groups.set(m.group, [])
    groups.get(m.group).push(m)
  }
  let cols = ''
  for (const [group, list] of groups) {
    cols += `<div class="fd-group"><span class="fd-group-name">${esc(group)}</span><span>${list.map((m) => esc(m.title)).join(', ')}</span></div>`
  }
  const flow = (label) => `<div class="fd-flow"><svg viewBox="0 0 12 28" width="12" height="28" aria-hidden="true"><path d="M6 0v25M1.5 20.5 6 26l4.500-5.500" fill="none" stroke="currentColor" stroke-width="1.500"/></svg><span>${label}</span></div>`
  return `<figure class="framework-diagram" aria-label="Artery architecture: modules emit events to one bus, and readers subscribe to it">
  <div class="fd-modules">${cols}</div>
  ${flow('modules emit')}
  <div class="fd-bus"><span class="fd-bus-title">Event bus</span><code>artery:&lt;module&gt;:&lt;event&gt;</code></div>
  ${flow('readers subscribe')}
  <div class="fd-readers"><span>Diagnostics</span><span>Telescope</span><span>Audit log</span><span>Metrics</span><span>Your code</span></div>
</figure>`
}

// ---------------------------------------------------------------------------
// Page templates
// ---------------------------------------------------------------------------
const FAVICON = 'assets/favicon.svg'
const OG_IMAGE = `${SITE.url}assets/img/card.jpg`
const BASE_PATH = new URL(SITE.url).pathname

// Last commit date of a source file. Needs full history in CI (fetch-depth: 0).
function lastModified(...files) {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cI', '--', ...files], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch { return '' }
}

// `path` is the page's path below the site root; null means "keep out of search".
function head({ title, description, prefix, path, type = 'website', fonts = [], jsonLd = [] }) {
  const url = path === null ? null : SITE.url + path
  const ld = jsonLd.length
    ? `\n<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': jsonLd }).replace(/</g, '\\u003c')}</script>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${url ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex'}">
<meta name="theme-color" content="#090909">
<meta name="color-scheme" content="dark">${url ? `\n<link rel="canonical" href="${url}">\n<meta property="og:url" content="${url}">` : ''}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${type}">
<meta property="og:locale" content="en_US">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Artery, the framework for Blood">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${prefix}${FAVICON}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${prefix}assets/img/apple-touch-icon.png">
${fonts.map((f) => `<link rel="preload" href="${prefix}assets/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${prefix}assets/styles.css">
<script defer src="${prefix}assets/site.js"></script>${ld}
</head>`
}

// `sheet` is for pages without a docs sidebar: the menu button opens these links instead.
function topbar(prefix, active = '', sheet = false) {
  const link = (href, label, key) => `<a class="nav-link${active === key ? ' is-active' : ''}" href="${href}">${label}</a>`
  return `<header class="topbar">
  <a class="brand" href="${prefix}" aria-label="Artery home">
    <img class="brand-drop" src="${prefix}assets/img/drop.svg" alt="" width="26" height="26">
    <span class="brand-word">Artery</span>
  </a>
  <nav class="topnav" aria-label="Primary">
    ${link(prefix + 'docs/start/', 'Docs', 'docs')}
    ${link(prefix + 'docs/framework/', 'Framework', 'framework')}
    ${link(prefix + 'docs/events/', 'Events', 'events')}
    ${link(prefix + 'docs/modules/', 'Modules', 'modules')}
  </nav>
  <div class="topbar-right">
    <button class="search-trigger" type="button" data-search-open aria-label="Search documentation">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6.5 1a5.5 5.5 0 104.05 9.02l3.72 3.71.97-.97-3.71-3.72A5.5 5.5 0 006.5 1zm0 1.4a4.1 4.1 0 110 8.2 4.1 4.1 0 010-8.2z"/></svg><span class="search-trigger-label">Search</span><kbd>/</kbd>
    </button>
    <a class="topbar-icon" href="${SITE.repo}" target="_blank" rel="noopener" aria-label="Artery on GitHub" title="GitHub">
      <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
    </a>
    <a class="topbar-icon" href="${SITE.discord}" target="_blank" rel="noopener" aria-label="Blood Discord" title="Discord">
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="M20.32 4.57A19.8 19.8 0 0015.36 3c-.21.38-.46.9-.63 1.31a18.3 18.3 0 00-5.46 0C9.1 3.9 8.85 3.38 8.63 3a19.7 19.7 0 00-4.96 1.57C1.6 8.48.86 12.3 1.23 16.06A19.9 19.9 0 007.3 19.2c.47-.64.89-1.32 1.25-2.03-.69-.26-1.35-.58-1.97-.96l.49-.38a14.2 14.2 0 0012.26 0l.49.38c-.62.38-1.28.7-1.98.96.36.71.78 1.39 1.25 2.03a19.8 19.8 0 006.08-3.14c.43-4.36-.73-8.15-3.05-11.49zM8.3 13.72c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.21 0 2.17 1.09 2.15 2.42 0 1.33-.95 2.41-2.15 2.41zm7.4 0c-1.18 0-2.15-1.08-2.15-2.41s.95-2.42 2.15-2.42c1.21 0 2.17 1.09 2.15 2.42 0 1.33-.94 2.41-2.15 2.41z"/></svg>
    </a>
    <button class="menu-btn" type="button" data-menu-toggle aria-label="Menu" aria-controls="${sheet ? 'site-menu' : 'sidebar'}" aria-expanded="false">
      <span></span><span></span><span></span>
    </button>
  </div>
</header>${sheet ? menuSheet(prefix) : ''}`
}

function menuSheet(prefix) {
  return `
<nav class="menu-sheet" id="site-menu" aria-label="Menu">
  <a href="${prefix}docs/start/">Getting started</a>
  <a href="${prefix}docs/framework/">What is Artery?</a>
  <a href="${prefix}docs/events/">Events</a>
  <a href="${prefix}docs/modules/">Modules</a>
  <a href="${SITE.repo}" target="_blank" rel="noopener">GitHub</a>
  <a href="${SITE.discord}" target="_blank" rel="noopener">Blood Discord</a>
</nav>`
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
        if (group !== s.name) html += `<li class="nav-sub-title">${esc(group)}</li>`
        for (const m of list) {
          const active = m.slug === currentSlug
          html += `<li${m.module.of ? ' class="nav-part"' : ''}><a class="${active ? 'is-active' : ''}" href="${prefix}${m.urlFromRoot}"${active ? ' aria-current="page"' : ''}>${esc(m.title)}</a></li>`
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
    <span>Artery</span>
    <span class="footer-dot">&middot;</span>
    <span class="footer-muted">the framework for <a href="https://blood-lang.org/" target="_blank" rel="noopener">Blood</a> &mdash; batteries included.</span>
  </div>
  <div class="footer-links">
    <a href="${SITE.repo}" target="_blank" rel="noopener">Artery source</a>
    <a href="${SITE.github}" target="_blank" rel="noopener">Blood on GitHub</a>
    <a href="${SITE.discord}" target="_blank" rel="noopener">Discord</a>
    <a href="https://blood-lang.org/" target="_blank" rel="noopener">blood-lang.org</a>
  </div>
</footer>`
}

function docsTemplate(page, rendered) {
  const prefix = prefixFor(page.dirs)
  const isMod = page.kind === 'module'
  const m = page.module
  const eventMod = isMod && catalog.modules.find((x) => x.id === m.id)
  const eventsHtml = isMod ? moduleEventsHtml(page, rendered.toc) : ''
  const modHeader = isMod
    ? `<p class="lede">${esc(m.blurb)}</p>
      <dl class="mod-facts">
        <div><dt>Namespace</dt><dd><code>${esc(m.ns)}</code></dd></div>
        <div><dt>Source</dt><dd><a href="${SITE.repo}/tree/main/packages/${m.folder}" target="_blank" rel="noopener">packages/${m.folder}</a></dd></div>
        ${eventMod ? `<div><dt>Event channels</dt><dd><a href="#event-channels">${eventMod.events.length} published</a></dd></div>` : ''}
      </dl>${partsHtml(page)}`
    : ''
  const tocList = `<ul>${rendered.toc.map((t) => `<li class="toc-l${t.level}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ul>`
  const tocHtml = rendered.toc.length
    ? `<aside class="toc" aria-label="On this page"><div class="toc-title">On this page</div>${tocList}</aside>`
    : ''
  const tocInline = rendered.toc.length ? `<details class="toc-inline"><summary>On this page</summary>${tocList}</details>` : ''
  // Module pages are generated from the package READMEs, so that is where edits go.
  const editUrl = isMod ? `${SITE.repo}/edit/main/packages/${m.folder}/README.md` : `${SITE.repo}/edit/main/site/${page.file}`
  const trail = [{ name: 'Docs', slug: 'start' }]
  if (isMod) trail.push({ name: 'Modules', slug: 'modules' })
  const crumbs = trail.filter((t) => t.slug !== page.slug)
  const pageUrl = SITE.url + page.urlFromRoot
  const modified = lastModified(page.file)
  const jsonLd = [
    {
      '@type': 'TechArticle',
      headline: page.seoTitle,
      description: page.description,
      url: pageUrl,
      mainEntityOfPage: pageUrl,
      image: OG_IMAGE,
      inLanguage: 'en',
      ...(modified ? { dateModified: modified } : {}),
      isPartOf: { '@id': `${SITE.url}#website` },
      about: { '@id': `${SITE.url}#software` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { name: SITE.name, item: SITE.url },
        ...crumbs.map((t) => ({ name: t.name, item: SITE.url + pageBySlug.get(t.slug).urlFromRoot })),
        { name: page.title, item: pageUrl },
      ].map((it, i) => ({ '@type': 'ListItem', position: i + 1, ...it })),
    },
  ]
  const body = `<a class="skip" href="#content">Skip to content</a>
${topbar(prefix, page.slug === 'framework' ? 'framework' : page.slug === 'events' ? 'events' : page.slug.startsWith('modules') ? 'modules' : 'docs')}
<div class="docs-shell">
  <div class="sidebar-backdrop" data-menu-close></div>
  <aside class="sidebar" id="sidebar" aria-label="Docs navigation">
    ${sidebar(prefix, page.slug)}
    <div class="sidebar-foot">Pre-alpha, toolchain 0.0.22 and 0.0.23</div>
  </aside>
  <main class="doc" id="content">
    <nav class="doc-crumbs" aria-label="Breadcrumb"><ol>${crumbs.map((t) => `<li><a href="${hrefBetween(page, t.slug)}">${t.name}</a></li>`).join('')}<li aria-current="page">${esc(page.title)}</li></ol></nav>
    <article class="prose">
      <h1>${esc(rendered.title)}</h1>
      ${modHeader}
      ${tocInline}
      ${rendered.html}
      ${eventsHtml}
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
  return `${head({ title: `${page.seoTitle} | Artery`, description: page.description, prefix, path: page.urlFromRoot, type: 'article', fonts: ['anton-400', 'plex-sans-400'], jsonLd })}<body class="docs" data-root="${prefix}">
${body}
</body>
</html>`
}

// ---------------------------------------------------------------------------
// Landing page
// ---------------------------------------------------------------------------
function landingHtml() {
  const prefix = ''
  const jsonLd = [
    { '@type': 'WebSite', '@id': `${SITE.url}#website`, name: SITE.name, url: SITE.url, description: SITE.description, inLanguage: 'en' },
    {
      '@type': 'SoftwareSourceCode',
      '@id': `${SITE.url}#software`,
      name: SITE.name,
      description: SITE.description,
      url: SITE.url,
      image: OG_IMAGE,
      codeRepository: SITE.repo,
      programmingLanguage: { '@type': 'ComputerLanguage', name: 'Blood', url: 'https://blood-lang.org/' },
    },
    ...(film ? [{
      '@type': 'VideoObject',
      name: 'Artery launch film',
      description: 'A request goes through an artery, and what an app needs is on the way: a short film about Artery, the framework for the Blood programming language.',
      thumbnailUrl: `${SITE.url}assets/video/poster.jpg`,
      contentUrl: `${SITE.url}assets/video/artery-launch.mp4`,
      uploadDate: film.date,
      duration: `PT${film.seconds}S`,
    }] : []),
  ]

  const body = `${topbar(prefix, '', true)}

${landingBody({ SITE, modules, tour, video: film, esc, codeBlock })}

${footer(prefix, false)}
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
  return `${head({ title: SITE.title, description: SITE.description, prefix, path: '', fonts: ['anton-400', 'plex-sans-400'], jsonLd })}<body class="landing" data-root="./">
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
// `curl .../install.sh | sh` is the installer of the repository.
const installer = join(ROOT, '../tools/install.sh')
if (existsSync(installer)) cpSync(installer, join(OUT, 'install.sh'))

const searchIndex = []
const pageMakers = {
  EVENT_CATALOG: () => eventCatalogHtml(),
  MODULE_INDEX: (page, toc) => moduleIndexHtml(page, toc),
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
      MODULE_INDEX: (toc) => pageMakers.MODULE_INDEX(page, toc),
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
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=start/"><link rel="canonical" href="${SITE.url}docs/start/"><title>Artery docs</title></head><body><p>Redirecting to <a href="start/">Getting started</a>&hellip;</p></body></html>`
)

// landing page
writeFileSync(join(OUT, 'index.html'), landingHtml())

// 404
writeFileSync(
  join(OUT, '404.html'),
  `${head({ title: 'Page not found | Artery', description: 'This page does not exist.', prefix: BASE_PATH, path: null })}<body class="docs" data-root="${BASE_PATH}">
${topbar(BASE_PATH, '', true)}
<main class="notfound">
  <div class="nf-code">404</div>
  <h1>Dead end in the bloodstream.</h1>
  <p>That page is not here. Try the docs, or search them with <kbd>/</kbd>.</p>
  <div class="hero-cta"><a class="btn btn-red" href="${BASE_PATH}docs/start/">Getting started</a><a class="btn btn-ghost" href="${BASE_PATH}docs/">Documentation</a></div>
</main>
${footer(BASE_PATH, true)}
<div class="search-modal" data-search-modal hidden><div class="search-panel" role="dialog" aria-modal="true" aria-label="Search documentation"><div class="search-input-row"><input type="search" placeholder="Search the docs&hellip;" data-search-input aria-label="Search the docs"><kbd>esc</kbd></div><div class="search-results" data-search-results></div></div></div>
</body></html>`
)

// client assets: search index + sitemap + llms.txt
writeFileSync(join(OUT, 'assets', 'search-index.js'), `window.__SEARCH_INDEX__ = ${JSON.stringify(searchIndex)};\n`)
const sitemapEntry = (path, modified) => `  <url><loc>${SITE.url}${path}</loc>${modified ? `<lastmod>${modified}</lastmod>` : ''}</url>`
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
  sitemapEntry('', lastModified('build.mjs', 'content')),
  ...orderedPages.filter((p) => existsSync(join(ROOT, p.file))).map((p) => sitemapEntry(p.urlFromRoot, lastModified(p.file))),
].join('\n')}\n</urlset>\n`
writeFileSync(join(OUT, 'sitemap.xml'), sitemap)
writeFileSync(
  join(OUT, 'llms.txt'),
  `# Artery\n\n> Artery is the framework for Blood (blood-lang.org): controllers, ORM, Inertia pages, login, mail, files, background jobs, API docs, GraphQL, a dashboard, cache, flags, authorization, durable workflows, payments, CMS, AI and more.\n\nModules publish what they do on \`artery:<module>:<event>\`, through the \`artery.diagnostics.Events\` service.\n\n## Pages\n\n${orderedPages
    .filter((p) => existsSync(join(ROOT, p.file)))
    .map((p) => `- [${p.title}](${SITE.url}${p.urlFromRoot}): ${p.blurb || ''}`)
    .join('\n')}\n`
)
writeFileSync(join(OUT, '.nojekyll'), '')

console.log(`built ${pages.filter((p) => existsSync(join(ROOT, p.file))).length} docs pages, ${libraries.length} libraries, ${catalog.modules.length} event namespaces -> site/dist/`)
