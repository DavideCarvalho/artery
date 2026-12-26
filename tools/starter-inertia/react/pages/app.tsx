import { createInertiaApp } from '@inertiajs/react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import '../public/style.css'

const pages = import.meta.glob(['./**/*.tsx', '!./app.tsx', '!./render.tsx'])

createInertiaApp({
  resolve: (name) => pages[`./${name}.tsx`]() as Promise<never>,
  setup({ el, App, props }) {
    // Drawn on the server already: React takes it as it is.
    if (el!.hasAttribute('data-server-rendered')) hydrateRoot(el!, <App {...props} />)
    else createRoot(el!).render(<App {...props} />)
  },
})
