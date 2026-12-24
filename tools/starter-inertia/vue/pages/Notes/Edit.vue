<script setup lang="ts">
import { useForm } from '@inertiajs/vue3'
import Layout from '../Layout.vue'
import type { Note } from '../types'

const props = defineProps<{ note: Note }>()

const form = useForm({ title: props.note.title, body: props.note.body })
</script>

<template>
  <Layout title="Change a note">
    <form @submit.prevent="form.put(`/notes/${note.id}`)">
      <label>Title <input v-model="form.title" /></label>
      <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
      <label>Body <textarea v-model="form.body"></textarea></label>
      <button :disabled="form.processing">Save</button>
    </form>
  </Layout>
</template>
