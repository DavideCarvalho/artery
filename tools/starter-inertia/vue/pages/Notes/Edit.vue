<script setup lang="ts">
import { useT } from '../i18n'
import { useForm } from '@inertiajs/vue3'
import Layout from '../Layout.vue'
import type { Note } from '../types'

const props = defineProps<{ note: Note }>()

const form = useForm({ title: props.note.title, body: props.note.body })

const t = useT()
</script>

<template>
  <Layout :title="t('pages.notes.change')">
    <form @submit.prevent="form.put(`/notes/${note.id}`)">
      <label>{{ t('pages.field.title') }} <input v-model="form.title" /></label>
      <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
      <label>{{ t('pages.field.body') }} <textarea v-model="form.body"></textarea></label>
      <button :disabled="form.processing">{{ t('pages.notes.save') }}</button>
    </form>
  </Layout>
</template>
