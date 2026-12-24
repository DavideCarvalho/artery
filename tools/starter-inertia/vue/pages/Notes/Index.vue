<script setup lang="ts">
import { Link, router, useForm } from '@inertiajs/vue3'
import Layout from '../Layout.vue'
import type { Note } from '../types'

defineProps<{ notes: Note[] }>()

const form = useForm({ title: '', body: '' })

function write() {
  form.post('/notes', { onSuccess: () => form.reset() })
}
</script>

<template>
  <Layout title="Notes">
    <form @submit.prevent="write">
      <label>Title <input v-model="form.title" /></label>
      <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
      <label>Body <textarea v-model="form.body"></textarea></label>
      <button :disabled="form.processing">Save</button>
    </form>
    <ul>
      <li v-for="note in notes" :key="note.id">
        <Link :href="`/notes/${note.id}`">{{ note.title }}</Link>
        <button @click="router.delete(`/notes/${note.id}`)">Delete</button>
      </li>
    </ul>
  </Layout>
</template>
