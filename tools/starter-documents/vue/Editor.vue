<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useT } from '../i18n'
import { BUTTONS, type EditorState, type OpenEditor } from './documents'

const props = defineProps<{ room: string; name: string; write: boolean }>()
const t = useT()
const place = ref<HTMLElement>()
const state = ref<EditorState>({ status: 'connecting', people: [], active: [], write: props.write })
let editor: OpenEditor | undefined
let left = false

onMounted(async () => {
  const { openEditor } = await import('./tiptap')
  // The reader may have gone to another page meanwhile.
  if (left) return
  editor = openEditor(place.value!, props.room, props.name, t('pages.documents.text'), props.write, (now) => { state.value = now })
})
onBeforeUnmount(() => {
  left = true
  editor?.close()
})
</script>

<template>
  <div class="document-bar">
    <span aria-live="polite">{{ t(`pages.documents.status.${state.status}`) }}</span>
    <ul class="people" :aria-label="t('pages.documents.people')">
      <li v-for="one in state.people" :key="one.name" :style="{ backgroundColor: one.color }">{{ one.name }}</li>
    </ul>
  </div>
  <p v-if="!state.write && state.status !== 'refused'">{{ t('pages.documents.read_only') }}</p>
  <div class="editor">
    <div v-if="state.write" role="toolbar" :aria-label="t('pages.documents.tools')">
      <button v-for="one in BUTTONS" :key="one.kind" type="button" :title="t(`pages.documents.press.${one.word}`)" :aria-label="t(`pages.documents.press.${one.word}`)" :aria-pressed="state.active.includes(one.kind)" @click="editor?.press(one.kind)">{{ one.sign }}</button>
    </div>
    <div ref="place" class="written"></div>
  </div>
</template>
