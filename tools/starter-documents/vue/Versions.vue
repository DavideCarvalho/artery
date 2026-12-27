<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useDate, useT } from '../i18n'
import { send, type Version } from './documents'

const props = defineProps<{ id: number; write: boolean }>()
const t = useT()
const date = useDate()
const versions = ref<Version[]>([])
const shown = ref<{ id: number; html: string }>()
const title = ref('')
const problem = ref('')
const at = `/documents/${props.id}/versions`

async function attempt(work: () => Promise<void>) {
  problem.value = ''
  try {
    await work()
  } catch (error) {
    problem.value = error instanceof Error && error.message ? error.message : t('pages.documents.failed')
  }
}
const load = async () => { versions.value = (await send<{ versions: Version[] }>(at)).versions }
const keep = () => attempt(async () => {
  await send(at, { title: title.value })
  title.value = ''
  await load()
})
const look = (id: number) => attempt(async () => { shown.value = { id, html: (await send<{ html: string }>(`${at}/${id}`)).html } })
const restore = (id: number) => attempt(async () => {
  if (!confirm(t('pages.documents.restore_sure'))) return
  versions.value = (await send<{ versions: Version[] }>(`${at}/${id}/restore`, {})).versions
  shown.value = undefined
})
onMounted(() => attempt(load))
</script>

<template>
  <h2>{{ t('pages.documents.versions') }}</h2>
  <p v-if="problem" class="error" role="alert">{{ problem }}</p>
  <form v-if="write" @submit.prevent="keep">
    <label>{{ t('pages.documents.version_name') }} <input v-model="title" required maxlength="120" /></label>
    <button>{{ t('pages.documents.keep') }}</button>
  </form>
  <p v-if="versions.length === 0">{{ t('pages.documents.no_versions') }}</p>
  <ul class="versions">
    <li v-for="one in versions" :key="one.id">
      <span>{{ one.title || t('pages.documents.automatic') }} <small>{{ one.author ? t('pages.documents.by', { who: one.author, date: date(one.at_ms, true) }) : date(one.at_ms, true) }}</small></span>
      <button type="button" @click="look(one.id)">{{ t('pages.documents.look') }}</button>
      <!-- The server made this HTML from the document: there is no script in it. -->
      <section v-if="shown?.id === one.id" class="version">
        <div class="written" v-html="shown.html"></div>
        <p class="actions">
          <button v-if="write" type="button" @click="restore(one.id)">{{ t('pages.documents.restore') }}</button>
          <button type="button" @click="shown = undefined">{{ t('pages.documents.close') }}</button>
        </p>
      </section>
    </li>
  </ul>
</template>
