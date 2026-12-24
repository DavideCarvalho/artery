import { createInertiaApp } from '@inertiajs/react'
import { createRoot } from 'react-dom/client'
import '../public/style.css'

const pages = import.meta.glob(['./**/*.tsx', '!./app.tsx'])

createInertiaApp({
  resolve: (name) => pages[`./${name}.tsx`]() as Promise<never>,
  setup({ el, App, props }) {
    createRoot(el!).render(<App {...props} />)
  },
})
