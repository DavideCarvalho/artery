// Draws a page on the server, for its first visit: see ssr.ts. Nothing here or in a component's body
// may use `window` or `document`. In `useEffect` they are fine: it runs in the browser alone.
import { createInertiaApp } from '@inertiajs/react'
import { renderToString } from 'react-dom/server'

const pages = import.meta.glob(['./**/*.tsx', '!./app.tsx', '!./render.tsx'])

export default (page: never) =>
  createInertiaApp({
    page,
    render: renderToString,
    resolve: (name) => pages[`./${name}.tsx`]() as Promise<never>,
    setup: ({ App, props }) => <App {...props} />,
  })
