<script setup lang="ts">
import { Link, useForm } from '@inertiajs/vue3'
import { useDate, useT } from '../i18n'
import Layout from '../Layout.vue'
import type { Document, Paged } from '../types'

defineProps<{ documents: Paged<Document> }>()
const t = useT()
const date = useDate()
const form = useForm({ title: '' })
</script>

<template>
  <Layout :title="t('pages.documents.title')">
    <form @submit.prevent="form.post('/documents')">
      <label>{{ t('pages.documents.name') }} <input v-model="form.title" required maxlength="120" /></label>
      <p v-if="form.errors.title" class="error">{{ form.errors.title }}</p>
      <button :disabled="form.processing">{{ t('pages.documents.start') }}</button>
    </form>
    <p v-if="documents.rows.length === 0">{{ t('pages.documents.none') }}</p>
    <ul>
      <li v-for="one in documents.rows" :key="one.id">
        <Link :href="`/documents/${one.id}`">{{ one.title }}</Link>
        <small>{{ t('pages.documents.by', { who: one.created_by, date: date(one.created_at) }) }}</small>
      </li>
    </ul>
    <nav v-if="documents.last_page > 1" class="pages" :aria-label="t('pages.crud.pages')">
      <Link v-if="documents.page > 1" :href="`/documents?page=${documents.page - 1}`">{{ t('pages.crud.previous') }}</Link>
      <span>{{ t('pages.crud.page', { page: documents.page, last: documents.last_page }) }}</span>
      <Link v-if="documents.page < documents.last_page" :href="`/documents?page=${documents.page + 1}`">{{ t('pages.crud.next') }}</Link>
    </nav>
  </Layout>
</template>
