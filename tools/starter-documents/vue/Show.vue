<script setup lang="ts">
import { Link, router, useForm, usePage } from '@inertiajs/vue3'
import { useT } from '../i18n'
import Layout from '../Layout.vue'
import type { Document } from '../types'
import './documents.css'
import Editor from './Editor.vue'
import Versions from './Versions.vue'

const props = defineProps<{ document: Document; room: string; write: boolean }>()
const t = useT()
const page = usePage()
const form = useForm({ title: props.document.title })

function remove() {
  if (confirm(t('pages.documents.delete_sure'))) router.delete(`/documents/${props.document.id}`)
}
</script>

<template>
  <Layout :title="document.title">
    <Editor :key="room" :room="room" :name="String(page.props.user)" :write="write" />
    <Versions :key="room" :id="document.id" :write="write" />
    <template v-if="write">
      <h2>{{ t('pages.documents.rename') }}</h2>
      <form @submit.prevent="form.put(`/documents/${document.id}`, { preserveScroll: true })">
        <label>{{ t('pages.documents.name') }} <input v-model="form.title" required maxlength="120" /></label>
        <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
        <button :disabled="form.processing">{{ t('pages.documents.save') }}</button>
      </form>
    </template>
    <p class="actions">
      <button v-if="write" type="button" class="danger" @click="remove">{{ t('pages.documents.delete') }}</button>
      <Link href="/documents">{{ t('pages.documents.back') }}</Link>
    </p>
  </Layout>
</template>
