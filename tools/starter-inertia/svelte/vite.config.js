import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// Under `artery dev`, Vite draws the first visit of a page, as build/ssr/ssr.js does in production.
const drawing = {
  name: 'draw-pages',
  configureServer(server) {
    server.middlewares.use('/render', async (request, response) => {
      let page = ''
      for await (const part of request) page += part
      try {
        const { default: render } = await server.ssrLoadModule('/pages/render.ts')
        response.end(JSON.stringify(await render(JSON.parse(page))))
      } catch (problem) {
        server.ssrFixStacktrace(problem)
        console.error(problem)
        response.statusCode = 500
        response.end('{}')
      }
    })
  },
}

export default defineConfig(({ command, isSsrBuild }) => ({
  plugins: [svelte({ preprocess: vitePreprocess() }), drawing],
  // The built files are served from `public/build`.
  base: command === 'build' ? '/build/' : '/',
  publicDir: false,
  // The page comes from the app, so assets must name Vite's server.
  server: { origin: `http://127.0.0.1:${process.env.VITE_PORT ?? 5173}` },
  // All in one file, so that it runs without node_modules.
  ssr: { noExternal: isSsrBuild ? true : undefined },
  build: isSsrBuild ? { outDir: 'build/ssr' } : {
    outDir: 'public/build',
    manifest: true,
    rolldownOptions: { input: 'pages/app.ts' },
  },
}))
