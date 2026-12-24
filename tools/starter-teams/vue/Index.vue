<script setup lang="ts">
import { Link, useForm, usePage } from '@inertiajs/vue3'
import { computed } from 'vue'
import { useT } from '../i18n'
import Layout from '../Layout.vue'
import { roleName, type TeamOf } from './teams'

defineProps<{ teams: TeamOf[] }>()

const form = useForm({ name: '' })
const page = usePage()
const problems = computed(() => Object.values(page.props.errors ?? {}) as string[])
const t = useT()
</script>

<template>
  <Layout :title="t('pages.teams.title')">
    <p v-for="message in problems" :key="message" class="error">{{ message }}</p>
    <p v-if="!teams.length">{{ t('pages.teams.none') }}</p>
    <ul>
      <li v-for="one in teams" :key="one.id">
        <Link :href="`/teams/${one.id}`">{{ one.name }}</Link> <small>{{ roleName(t, one.role) }}</small>
      </li>
    </ul>
    <h2>{{ t('pages.teams.new') }}</h2>
    <form @submit.prevent="form.post('/api/teams')">
      <label>{{ t('pages.teams.name') }} <input v-model="form.name" required maxlength="60" /></label>
      <button :disabled="form.processing">{{ t('pages.teams.create') }}</button>
    </form>
  </Layout>
</template>
