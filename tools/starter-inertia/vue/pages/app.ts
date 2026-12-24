import { createInertiaApp } from '@inertiajs/vue3'
import { createApp, h } from 'vue'
import '../public/style.css'

const pages = import.meta.glob('./**/*.vue')

createInertiaApp({
  resolve: (name) => pages[`./${name}.vue`]() as Promise<never>,
  setup({ el, App, props, plugin }) {
    createApp({ render: () => h(App, props) })
      .use(plugin)
      .mount(el!)
  },
})
