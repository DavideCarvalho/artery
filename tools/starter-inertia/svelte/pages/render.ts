// Draws a page on the server, for its first visit: see ssr.ts. Nothing here or in a component's script
// may use `window` or `document`. In `onMount` they are fine: it runs in the browser alone.
import { createInertiaApp } from '@inertiajs/svelte'
import { render } from 'svelte/server'

const pages = import.meta.glob('./**/*.svelte')

export default (page: never) =>
  createInertiaApp({
    page,
    resolve: (name) => pages[`./${name}.svelte`]() as Promise<never>,
    setup: ({ App, props }) => render(App, { props }),
  })
