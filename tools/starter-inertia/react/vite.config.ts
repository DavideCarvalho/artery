import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // The built files are served from `public/build`.
  base: command === 'build' ? '/build/' : '/',
  publicDir: false,
  // The page comes from the app, so assets must name Vite's server.
  server: { origin: `http://127.0.0.1:${process.env.VITE_PORT ?? 5173}` },
  build: {
    outDir: 'public/build',
    manifest: true,
    rolldownOptions: { input: 'pages/app.tsx' },
  },
}))
