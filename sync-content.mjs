#!/usr/bin/env node
// Vendors upstream Blood guide pages and the framework module docs into content/.
// Usage: node sync-content.mjs
// Sources can be overridden with BLOOD_REPO and FRAMEWORK_REPO env vars.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const bloodRepo = process.env.BLOOD_REPO || '/tmp/blood'
const frameworkRepo = process.env.FRAMEWORK_REPO || '/home/dudousxd/personal/oss/adonis-blood'

const guideDir = join(root, 'content', 'guide')
const moduleDir = join(root, 'content', 'framework', 'modules')
mkdirSync(guideDir, { recursive: true })
mkdirSync(moduleDir, { recursive: true })

// ---- 1. Blood guide cards -> content/guide -----------------------------------
const guidePages = [
  ['language', 'Language'],
  ['ownership', 'Ownership & memory'],
  ['effects', 'Effects & errors'],
  ['bytes', 'Bytes & text'],
  ['concurrency', 'Concurrency'],
  ['testing', 'Testing & verification'],
  ['packages', 'Packages'],
  ['ui', 'Native & terminal UI'],
  ['perf', 'Performance'],
  ['ffi', 'FFI & C'],
  ['style', 'Style'],
  ['naming', 'Naming'],
  ['traps', 'Traps'],
]
const pkgReadme = join(bloodRepo, 'pkg', 'README.md')
for (const [id] of guidePages) {
  const src = join(bloodRepo, 'docs', 'guide', `${id}.md`)
  if (!existsSync(src)) { console.warn('missing guide:', src); continue }
  let md = readFileSync(src, 'utf8')
  if (id === 'packages' && existsSync(pkgReadme)) {
    const pkg = readFileSync(pkgReadme, 'utf8')
      .replace(/^# Blood packages\s*\n/, '')
      .replace(/\[([^\]]+)\]\(\.\.\/\.\.\/([^)]+)\)/g, '[$1](https://github.com/anomalyco/blood/tree/HEAD/$2)')
    md = md.replace('<!-- include: pkg/README.md -->', pkg)
  }
  writeFileSync(join(guideDir, `${id}.md`), md)
}

// ---- 2. Built-in framework modules -------------------------------------------
// The order here is the order shown in the docs sidebar.
const modules = [
  // Core
  { id: 'context',   folder: 'agora-context',         title: 'Context',          group: 'Core',                  ns: 'agora.context',         blurb: 'Request-scoped values, baggage and W3C trace parents.' },
  { id: 'config',    folder: 'agora-config',          title: 'Config',           group: 'Core',                  ns: 'agora.config',          blurb: 'Central configuration with masking, versioning and diffs.' },
  { id: 'flags',     folder: 'agora-flags',           title: 'Flags',            group: 'Core',                  ns: 'agora.flags',           blurb: 'Feature flags, targeting rules, rollouts and evaluations.' },
  { id: 'authz',     folder: 'agora-authz',           title: 'Authorization',    group: 'Core',                  ns: 'agora.authz',           blurb: 'Roles, capabilities, policy evaluation and decision cache.' },
  { id: 'filter',    folder: 'agora-filter',          title: 'Filter',           group: 'Core',                  ns: 'agora.filter',          blurb: 'Typed queries and list filters with pagination.' },
  // Resilience & state
  { id: 'cache',     folder: 'adonis-cache',          title: 'Cache',            group: 'Resilience & state',    ns: 'adonis.cache',          blurb: 'In-memory cache with tags, TTL and stampede-safe gets.' },
  { id: 'lock',      folder: 'adonis-lock',           title: 'Lock',             group: 'Resilience & state',    ns: 'adonis.lock',           blurb: 'Named mutexes and leases with TTL and ownership tokens.' },
  { id: 'limiter',   folder: 'adonis-limiter',        title: 'Rate limiter',     group: 'Resilience & state',    ns: 'adonis.limiter',        blurb: 'Fixed-window limits, penalties and multi-limiters.' },
  { id: 'session',   folder: 'adonis-session',        title: 'Session',          group: 'Resilience & state',    ns: 'adonis.session',        blurb: 'Session store, rotation, flash data and cookie binding.' },
  { id: 'resilience',folder: 'agora-resilience',      title: 'Resilience',       group: 'Resilience & state',    ns: 'agora.resilience',      blurb: 'Retry with backoff, circuit breakers, timeouts and bulkheads.' },
  { id: 'durable',   folder: 'agora-durable',         title: 'Durable workflows',group: 'Resilience & state',    ns: 'agora.durable',         blurb: 'Replayable steps, signals, timers and scheduled runs.' },
  // Web
  { id: 'http',      folder: 'adonis-http',           title: 'HTTP',             group: 'Web',                   ns: 'adonis.http',           blurb: 'Router, request, response and cookies.' },
  // Security
  { id: 'hash',      folder: 'adonis-hash',           title: 'Hash',             group: 'Security',              ns: 'adonis.hash',           blurb: 'Password hashing, verification and rehash checks.' },
  { id: 'encryption',folder: 'adonis-encryption',     title: 'Encryption',       group: 'Security',              ns: 'adonis.encryption',     blurb: 'Authenticated encryption with key rotation.' },
  { id: 'crypto',    folder: 'agora-crypto',          title: 'Crypto',           group: 'Security',              ns: 'agora.crypto',          blurb: 'Versioned keys, encrypt/sign/HMAC and sealed envelopes.' },
  { id: 'authkit',   folder: 'agora-authkit',         title: 'AuthKit',          group: 'Security',              ns: 'agora.authkit',         blurb: 'Personal access tokens, PKCE, password policy and lockout.' },
  // Observability
  { id: 'events',    folder: 'agora-diagnostics',     title: 'Events & diagnostics', group: 'Observability',     ns: 'agora.diagnostics',     blurb: 'The built-in event bus every module publishes to.' },
  { id: 'telescope', folder: 'agora-telescope',       title: 'Telescope',        group: 'Observability',         ns: 'agora.telescope',       blurb: 'Entry store, sampling, redaction, fingerprints and alerts.' },
  { id: 'telescope-server', folder: 'agora-telescope-server', title: 'Telescope server', group: 'Observability', ns: 'agora.telescope.server', blurb: 'Central ingest, app registry, querying and retention.' },
  // Product
  { id: 'payments',  folder: 'agora-payments',        title: 'Payments',         group: 'Product',               ns: 'agora.payments',        blurb: 'Money, customers, subscriptions, invoices and webhooks.' },
  { id: 'media',     folder: 'agora-media',           title: 'Media',            group: 'Product',               ns: 'agora.media',           blurb: 'Collections, disks, conversions and attachments.' },
  { id: 'cms',       folder: 'agora-cms',             title: 'CMS',              group: 'Product',               ns: 'agora.cms',             blurb: 'Schema-first collections, drafts, localization and versions.' },
  // Realtime
  { id: 'collaboration', folder: 'agora-collaboration', title: 'Collaboration',  group: 'Realtime',              ns: 'agora.collaboration',   blurb: 'Documents, access rules, versions, comments and presence.' },
  // Agent
  { id: 'agent',     folder: 'agora-agent',           title: 'Agent',            group: 'Agent',                 ns: 'agora.agent',           blurb: 'Tool registry, agent loop, governance and guardrails.' },
  // Ops
  { id: 'sail',      folder: 'agora-sail',            title: 'Sail',             group: 'Ops',                   ns: 'agora.sail',            blurb: 'Local environment config, ports and compose generation.' },
]


// ---------------------------------------------------------------------------
// Docs presentation: every module page reads as a built-in framework module.
// The READMEs in the port workspace keep the full port provenance; the public
// docs page drops the "port of X" preface and keeps the substance (API,
// behaviour, design notes, deliberate omissions, tests).
// ---------------------------------------------------------------------------
function presentAsBuiltIn(body, m) {
  const firstH2 = body.search(/^##\s+/m)
  let preface = firstH2 === -1 ? body : body.slice(0, firstH2)
  let rest = firstH2 === -1 ? '' : body.slice(firstH2)

  // Keep any blockquote callouts from the preface (for example the crypto warning).
  const callouts = preface
    .split('\n')
    .filter((line) => line.startsWith('>'))
    .join('\n')
    .trim()

  const pkgDir = join(frameworkRepo, 'packages', m.folder)
  let layout = 'The module lives in the `' + m.folder + '` package of the framework source tree.'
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

  const intro = [
    '> **Built into the framework.** `' + m.ns + '` is not a separate library to install or version: it ships inside Blood\'s framework. ' + m.blurb,
    '',
    callouts,
    callouts ? '' : null,
    'Everything below is the reference for the built-in module: public API, behaviour, design choices, what is deliberately left out, and the tests that cover it. The core is synchronous and deterministic — time arrives as `now_ms: u64`, randomness comes from the caller, and state lives in in-memory stores behind the module\'s contracts.',
    '',
  ].filter((x) => x !== null).join('\n')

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
        out.push('')
        out.push(layout)
        out.push('')
        skippingLayout = true
      }
      continue
    }
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

const index = []
for (const m of modules) {
  const readme = join(frameworkRepo, 'packages', m.folder, 'README.md')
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
  index.push({ id: m.id, title: m.title, group: m.group, ns: m.ns, blurb: m.blurb })
}
writeFileSync(join(moduleDir, 'index.json'), JSON.stringify(index, null, 2) + '\n')
console.log(`synced ${guidePages.length} guide pages, ${index.length} built-in modules -> ${resolve(moduleDir)}`)
