<script setup lang="ts">
import { router, useForm, usePage } from '@inertiajs/vue3'
import { computed, watch } from 'vue'
import { useT } from '../i18n'
import Layout from '../Layout.vue'
import { roleName, type Invitation, type Member, type TeamOf } from './teams'

const props = defineProps<{ team: TeamOf; me: number; members: Member[]; invitations: Invitation[]; roles: string[]; manages: boolean }>()

const invite = useForm({ email: '', role: 'member' })
const rename = useForm({ name: props.team.name })
const page = usePage()
const problems = computed(() => Object.values(page.props.errors ?? {}) as string[])
const t = useT()
const at = computed(() => `/api/teams/${props.team.id}`)
const owner = computed(() => props.team.role === 'owner')
// Another team is another form.
watch(() => [props.team.id, props.team.name], () => (rename.name = props.team.name))

function post(path: string, data: Record<string, string | number> = {}, sure?: string) {
  if (!sure || confirm(sure)) router.post(`${at.value}${path}`, data, { preserveScroll: true })
}
const chosen = (event: Event) => (event.target as HTMLSelectElement).value
const sendInvitation = () => invite.post(`${at.value}/invitations`, { preserveScroll: true, onSuccess: () => invite.reset() })
</script>

<template>
  <Layout :title="team.name">
    <p v-for="message in problems" :key="message" class="error">{{ message }}</p>
    <p><small>{{ t('pages.teams.you_are', { role: roleName(t, team.role) }) }}</small></p>

    <h2>{{ t('pages.teams.members') }}</h2>
    <ul>
      <li v-for="one in members" :key="one.user_id" class="row">
        <span class="name">{{ one.email }} <small v-if="one.user_id === me">{{ t('pages.teams.you') }}</small></span>
        <select v-if="manages && roles.includes(one.role)" :aria-label="`${t('pages.teams.role')}: ${one.email}`" :value="one.role" @change="post(`/members/${one.user_id}/role`, { role: chosen($event) })">
          <option v-for="role in roles" :key="role" :value="role">{{ roleName(t, role) }}</option>
        </select>
        <small v-else>{{ roleName(t, one.role) }}</small>
        <button v-if="owner && one.user_id !== me" type="button" @click="post('/owner', { member: one.user_id }, t('pages.teams.owner_sure', { who: one.email }))">{{ t('pages.teams.make_owner') }}</button>
        <button v-if="manages && roles.includes(one.role) && one.user_id !== me" type="button" class="danger" @click="post(`/members/${one.user_id}/remove`, {}, t('pages.teams.remove_sure', { who: one.email }))">{{ t('pages.teams.remove') }}</button>
      </li>
    </ul>

    <template v-if="manages">
      <h2>{{ t('pages.teams.invite') }}</h2>
      <form @submit.prevent="sendInvitation">
        <label>{{ t('pages.teams.email') }} <input v-model="invite.email" type="email" required /></label>
        <label>{{ t('pages.teams.role') }}
          <select v-model="invite.role">
            <option v-for="role in roles" :key="role" :value="role">{{ roleName(t, role) }}</option>
          </select>
        </label>
        <button :disabled="invite.processing">{{ t('pages.teams.send') }}</button>
      </form>
      <h2 v-if="invitations.length">{{ t('pages.teams.waiting') }}</h2>
      <ul>
        <li v-for="one in invitations" :key="one.email" class="row">
          <span class="name">{{ one.email }}</span> <small>{{ roleName(t, one.role) }}</small>
          <button type="button" @click="post('/invitations', { email: one.email, role: one.role })">{{ t('pages.teams.again') }}</button>
          <button type="button" @click="post('/invitations/revoke', { email: one.email })">{{ t('pages.teams.revoke') }}</button>
        </li>
      </ul>

      <h2>{{ t('pages.teams.rename') }}</h2>
      <form @submit.prevent="rename.post(`${at}/name`, { preserveScroll: true })">
        <label>{{ t('pages.teams.name') }} <input v-model="rename.name" required maxlength="60" /></label>
        <button :disabled="rename.processing">{{ t('pages.teams.save') }}</button>
      </form>
    </template>

    <p class="actions">
      <button type="button" @click="post('/leave', {}, t('pages.teams.leave_sure'))">{{ t('pages.teams.leave') }}</button>
      <button v-if="owner" type="button" class="danger" @click="post('/delete', {}, t('pages.teams.delete_sure'))">{{ t('pages.teams.delete') }}</button>
    </p>
  </Layout>
</template>
