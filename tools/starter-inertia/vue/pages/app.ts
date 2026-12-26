import { createInertiaApp } from '@inertiajs/vue3'
import { createApp, createSSRApp, h } from 'vue'
import '../public/style.css'

const pages = import.meta.glob('./**/*.vue')

createInertiaApp({
  resolve: (name) => pages[`./${name}.vue`]() as Promise<never>,
  setup({ el, App, props, plugin }) {
    // Drawn on the server already: Vue takes it as it is.
    const start = el!.hasAttribute('data-server-rendered') ? createSSRApp : createApp
    start({ render: () => h(App, props) })
      .use(plugin)
      .mount(el!)
  },
})
