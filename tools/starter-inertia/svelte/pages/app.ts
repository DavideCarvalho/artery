import { createInertiaApp } from '@inertiajs/svelte'
import { mount } from 'svelte'
import '../public/style.css'

const pages = import.meta.glob('./**/*.svelte')

createInertiaApp({
  resolve: (name) => pages[`./${name}.svelte`]() as Promise<never>,
  setup({ el, App, props }) {
    mount(App, { target: el!, props })
  },
})
