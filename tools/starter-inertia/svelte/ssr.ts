// The process that draws the first visit of a page. `artery build` writes it, with all it needs, to
// build/ssr/ssr.js. Run it beside the app, with SSR_URL set in the app: `node build/ssr/ssr.js`.
import createServer from '@inertiajs/svelte/server'
import render from './pages/render'

createServer(render, {
  // Anybody who reaches it can stop it, so it answers this machine alone unless you say otherwise.
  host: process.env.SSR_HOST ?? '127.0.0.1',
  port: Number(process.env.SSR_PORT ?? 13714),
})
