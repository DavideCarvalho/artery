<script setup lang="ts">
import { useT } from '../i18n'
import { Link, router, useForm } from '@inertiajs/vue3'
import Layout from '../Layout.vue'
import type { Note } from '../types'

defineProps<{ notes: Note[] }>()

const form = useForm({ title: '', body: '' })

function write() {
  form.post('/notes', { onSuccess: () => form.reset() })
}

const t = useT()
</script>

<template>
  <Layout :title="t('pages.notes.title')">
    <form @submit.prevent="write">
      <label>{{ t('pages.field.title') }} <input v-model="form.title" /></label>
      <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
      <label>{{ t('pages.field.body') }} <textarea v-model="form.body"></textarea></label>
      <button :disabled="form.processing">{{ t('pages.notes.save') }}</button>
    </form>
    <p>{{ t('pages.notes.count', { count: notes.length }) }}</p>
    <ul>
      <li v-for="note in notes" :key="note.id">
        <Link :href="`/notes/${note.id}`">{{ note.title }}</Link>
        <button @click="router.delete(`/notes/${note.id}`)">{{ t('pages.notes.delete') }}</button>
      </li>
    </ul>
  </Layout>
</template>
