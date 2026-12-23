#!/usr/bin/env node
// Tiny static server for dist/ so the site can be previewed locally.
// Usage: node serve.mjs [port]   (default 4173)
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'dist')
const PORT = Number(process.argv[2] || process.env.PORT || 4173)

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
}

if (!existsSync(ROOT)) {
  console.error('site/dist/ not found. Run `node site/build.mjs` first.')
  process.exit(1)
}

const server = createServer((req, res) => {
  let pathname
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname) } catch { pathname = '/' }
  pathname = pathname.replace(/^\/artery\//, '/') // same base path as GitHub Pages
  const rel = normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '')
  let file = join(ROOT, rel)
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) {
    const notFound = join(ROOT, '404.html')
    res.writeHead(404, { 'content-type': TYPES['.html'] })
    res.end(existsSync(notFound) ? readFileSync(notFound) : 'Not found')
    return
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-cache',
  })
  res.end(readFileSync(file))
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Artery site preview: http://127.0.0.1:${PORT}/`)
})
