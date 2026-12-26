import { createInertiaApp } from '@inertiajs/svelte'
import { hydrate, mount } from 'svelte'
import '../public/style.css'

const pages = import.meta.glob('./**/*.svelte')

createInertiaApp({
  resolve: (name) => pages[`./${name}.svelte`]() as Promise<never>,
  setup({ el, App, props }) {
    // Drawn on the server already: Svelte takes it as it is.
    const start = el!.hasAttribute('data-server-rendered') ? hydrate : mount
    start(App, { target: el!, props })
  },
})
