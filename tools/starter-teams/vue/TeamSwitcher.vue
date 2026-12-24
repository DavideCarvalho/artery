<script setup lang="ts">
import { Link, router, usePage } from '@inertiajs/vue3'
import { computed, ref, watch } from 'vue'
import { useT } from '../i18n'
import './teams.css'
import { send, teamInPath, type TeamOf } from './teams'

// The teams of who is signed in, in the menu. The team of a page is in its address.
const page = usePage()
const user = computed(() => page.props.user as string | null)
const teams = ref<TeamOf[]>([])
const here = computed(() => teamInPath(page.url))
const t = useT()

// Asked again after each page: a team may have been made, joined or left.
watch(() => page.props, () => {
  if (user.value) send<{ teams: TeamOf[] }>('/api/teams').then((found) => (teams.value = found.teams)).catch(() => {})
  else teams.value = []
}, { immediate: true })
const go = (event: Event) => router.visit(`/teams/${(event.target as HTMLSelectElement).value}`)
</script>

<template>
  <span v-if="user" class="team-switch">
    <Link href="/teams">{{ t('pages.teams.title') }}</Link>
    <select v-if="teams.length" :aria-label="t('pages.teams.switch')" :value="here" @change="go">
      <option v-if="!teams.some((one) => one.id === here)" :value="here" disabled>{{ t('pages.teams.choose') }}</option>
      <option v-for="one in teams" :key="one.id" :value="one.id">{{ one.name }}</option>
    </select>
  </span>
</template>
