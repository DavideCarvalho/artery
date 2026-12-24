<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import './bell.css'
import { useT } from './i18n'
import { choices, choose, read, readAll, upTo, watch, type Choice, type Listed, type Notice } from './notifications'

const t = useT()
const listed = ref<Listed | null>(null)
const open = ref(false)
const mail = ref<Choice[]>([])
const button = ref<HTMLButtonElement>()
const unread = computed(() => listed.value?.unread ?? 0)
let pages = 1
let asked = 0
let stop = () => {}

function load() {
  const mine = ++asked
  // An answer that was overtaken by a later question is dropped.
  upTo(pages).then((found) => mine === asked && (listed.value = found)).catch(() => {})
}
// On the window: the button that had the focus may be gone, as after "Mark all as read".
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value) return
  open.value = false
  button.value?.focus()
}
onMounted(() => {
  stop = watch(load)
  window.addEventListener('keydown', escape)
})
onUnmounted(() => {
  stop()
  window.removeEventListener('keydown', escape)
})

// Here and not in the template, which does not see `document`.
const when = (ms: number) => new Date(ms).toLocaleString(document.documentElement.lang || undefined)
function toggle() {
  if (!open.value) choices().then((found) => (mail.value = found.choices)).catch(() => {})
  open.value = !open.value
}
async function follow(notice: Notice) {
  await read(notice.id).catch(() => {})
  load()
  if (notice.link) {
    open.value = false
    router.visit(notice.link)
  }
}
function more() {
  pages += 1
  load()
}
const all = () => readAll(Math.max(...(listed.value?.items.map((one) => one.updated_ms) ?? [0]))).then(load)
// The box moves at once; what the server has is shown when it answers, or again when it refuses.
function set(name: string, event: Event) {
  const email = (event.target as HTMLInputElement).checked
  mail.value = mail.value.map((one) => (one.name === name ? { ...one, email } : one))
  choose(name, email).catch(() => choices()).then((found) => found && (mail.value = found.choices)).catch(() => {})
}
</script>

<template>
  <div class="bell">
    <button ref="button" type="button" :aria-label="t('pages.bell.count', { count: unread })" :aria-expanded="open" @click="toggle">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" /><path d="M10 20.5a2.3 2.3 0 0 0 4 0" /></svg>
      <span aria-live="polite">{{ unread > 0 ? unread : '' }}</span>
    </button>
    <section v-if="open" class="bell-panel" :aria-label="t('pages.bell.title')">
      <button v-if="unread > 0" type="button" @click="all">{{ t('pages.bell.all') }}</button>
      <p v-if="listed && listed.items.length === 0">{{ t('pages.bell.none') }}</p>
      <ul>
        <li v-for="notice in listed?.items ?? []" :key="notice.id" :class="{ unread: !notice.read_ms }">
          <strong>{{ notice.title }}</strong>
          <p>{{ notice.body }}</p>
          <small>{{ when(notice.updated_ms) }}</small>{{ ' ' }}
          <button v-if="notice.link || !notice.read_ms" type="button" @click="follow(notice)">{{ notice.link ? t('pages.bell.open') : t('pages.bell.read') }}</button>
        </li>
      </ul>
      <button v-if="listed?.more" type="button" @click="more">{{ t('pages.bell.more') }}</button>
      <details v-if="mail.length > 0">
        <summary>{{ t('pages.bell.mail') }}</summary>
        <label v-for="one in mail" :key="one.name">
          <input type="checkbox" :checked="one.email" :disabled="one.required" @change="set(one.name, $event)" />
          {{ one.label }}{{ one.required ? ` (${t('pages.bell.always')})` : '' }}
        </label>
      </details>
    </section>
  </div>
</template>
