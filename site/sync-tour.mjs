#!/usr/bin/env node
// Runs examples/tour and stores its code and the events it published in
// content/tour.json, so the landing page only shows code that ran.
// Usage: node site/sync-tour.mjs   (needs the Blood toolchain and Clang)
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = dirname(fileURLToPath(import.meta.url))
const repo = resolve(site, '..')
const source = readFileSync(join(repo, 'examples/tour/tour.blood'), 'utf8')

function dedent(text) {
  const lines = text.replace(/^\n+|\s+$/g, '').split('\n')
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length))
  return lines.map((l) => l.slice(indent)).join('\n')
}

// Code between `// tour:begin <name>` and `// tour:end`. A block can have several names,
// separated by commas, and a name several blocks. `<name>/<tab>` puts a block in a tab:
// the code of such a name is a list of `{ tab, code }`.
const blocks = new Map()
for (const m of source.matchAll(/^ *\/\/ tour:begin (.+)\n([\s\S]*?)^ *\/\/ tour:end/gm)) {
  for (const name of m[1].split(',').map((n) => n.trim())) {
    const [key, tab] = name.split('/')
    if (tab) blocks.set(key, [...(blocks.get(key) ?? []), { tab, code: dedent(m[2]) }])
    else blocks.set(key, [blocks.get(key), dedent(m[2])].filter(Boolean).join('\n\n'))
  }
}

const output = execFileSync('blood', ['run', 'artery.examples.tour.main'], { cwd: repo, encoding: 'utf8' })

// A payload is encoded as {"Text":{"0":value}}.
const plain = (payload) => Object.values(Object.values(payload)[0])[0]
const events = new Map()
let stop = null
let refusal = ''
for (const line of output.split('\n')) {
  if (line.startsWith('= ')) refusal = JSON.stringify(JSON.parse(line.slice(2)), null, 2)
  else if (line.startsWith('# ')) events.set((stop = line.slice(2)), [])
  else if (line.trim()) {
    const e = JSON.parse(line)
    events.get(stop).push({ ts: e.ts, lib: e.lib, event: e.event, fields: plain(e.payload).map((f) => [f.key, plain(f.value)]) })
  }
}

const stops = [...events].map(([title, list]) => {
  if (title === 'Agent') return null
  if (!blocks.has(title)) throw new Error(`examples/tour has no code block named ${title}`)
  if (!list.length) throw new Error(`${title} published nothing`)
  const id = title.toLowerCase().replace(/[^a-z]+/g, '-')
  // Milliseconds since the first event of the stop.
  for (const e of list.toReversed()) e.ts -= list[0].ts
  return { id, title, module: (list.find((e) => e.lib !== 'http') ?? list[0]).lib, code: blocks.get(title), events: list }
}).filter(Boolean)
const starter = (file) => readFileSync(join(repo, 'tools/starter-inertia', file), 'utf8')
const notes = starter('common/controllers/notes.blood')
const cut = (from, to) => { const at = notes.indexOf(from); if (at < 0) throw new Error(`no ${from}`); return notes.slice(at, notes.indexOf(to, at) + to.length) }
const pages = [
  { tab: 'Controller', code: [cut('@derive(std.Json)\nstruct NotesPage', '}'), '\n\n', cut('layer NotesController', '{\n').replace(' needs {', '\n    needs {'), cut('    fn list_notes() -> artery.http.HttpResponse fails { artery.Failure } {', '\n    }\n'), '\n', cut('    fn create_note(body: NewNote) -> artery.http.HttpResponse fails { artery.Failure } {', '\n    }\n'), '    ...\n}'].join('') },
  { tab: 'pages/Notes/Index.tsx', lang: 'tsx', code: starter('react/pages/Notes/Index.tsx').trim() },
]
const api = starter('common/controllers/notes_api.blood')
const at = api.indexOf('layer NotesApiController'); if (at < 0) throw new Error('no NotesApiController')
const login = [
  { tab: 'Controller', code: api.slice(at).trim().replace(' needs {', '\n    needs {').replace('Events, artery', 'Events,\n        artery').replaceAll(' fails {', '\n        fails {') },
  { tab: 'Routes', code: api.slice(api.indexOf('@derive(artery.Controller)'), at).trim() },
]
// Another service: the whole example, and its first test.
const calls = (file) => readFileSync(join(repo, 'examples/calls', file), 'utf8').replace(/^namespace .*\n+/, '').replaceAll('\t', '    ').trim()
const tried = /\/\/ landing:begin\n([\s\S]*?)\/\/ landing:end/.exec(calls('calls_tests.blood')); if (!tried) throw new Error('no landing test in examples/calls')
const client = [
  { tab: 'billing.blood', code: calls('billing.blood') },
  { tab: 'Controller', code: calls('orders.blood') },
  { tab: 'Test', code: tried[1].trim() },
]
writeFileSync(join(site, 'content/tour.json'), JSON.stringify({ stops, pages, login, client, controller: blocks.get('controller'), ai: blocks.get('ai'), chat: blocks.get('chat'), refusal, reader: blocks.get('reader'), model: blocks.get('model'), together: blocks.get('together') }, null, 2) + '\n')
console.log(`tour: ${stops.map((s) => `${s.title} (${s.events.length})`).join(', ')}`)
