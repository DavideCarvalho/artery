// Draws a page on the server, for its first visit: see ssr.ts. Nothing here or in a `setup` may use
// `window` or `document`. In `onMounted` they are fine: it runs in the browser alone.
import { createInertiaApp } from '@inertiajs/vue3'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

const pages = import.meta.glob('./**/*.vue')

export default (page: never) =>
  createInertiaApp({
    page,
    render: renderToString,
    resolve: (name) => pages[`./${name}.vue`]() as Promise<never>,
    setup: ({ App, props, plugin }) => createSSRApp({ render: () => h(App, props) }).use(plugin),
  })
