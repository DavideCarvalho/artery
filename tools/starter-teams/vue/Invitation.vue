<script setup lang="ts">
import { Link, router, usePage } from '@inertiajs/vue3'
import { computed, onMounted, ref } from 'vue'
import { useT } from '../i18n'
import Layout from '../Layout.vue'
import { linkToken, roleName, send, type Preview } from './teams'

const page = usePage()
const user = computed(() => page.props.user as string | null)
const token = linkToken()
const found = ref<Preview | null>(null)
const problem = ref('')
const declined = ref(false)
const t = useT()
onMounted(() => send<Preview>('/api/invitations/look', { token }).then((one) => (found.value = one)).catch(() => (problem.value = t('pages.teams.invitation.gone'))))

// Signed out here, so that the link stays in the address.
const signOut = () => send('/auth/logout', {}).then(() => location.reload())
const accept = () => send<{ team_id: number }>('/api/invitations/accept', { token }).then((done) => router.visit(`/teams/${done.team_id}`)).catch((e) => (problem.value = e.message))
const decline = () => send('/api/invitations/decline', { token }).then(() => (declined.value = true)).catch((e) => (problem.value = e.message))
</script>

<template>
  <Layout :title="t('pages.teams.invitation.title')">
    <p v-if="problem" class="error">{{ problem }}</p>
    <p v-if="declined" role="status">{{ t('pages.teams.invitation.declined') }}</p>
    <template v-else-if="found">
      <p>{{ t('pages.teams.invitation.text', { inviter: found.inviter_email, team: found.team_name, role: roleName(t, found.role) }) }}</p>
      <p>{{ t('pages.teams.invitation.for', { email: found.email }) }}</p>
      <template v-if="!user">
        <p>{{ t('pages.teams.invitation.signed_out') }}</p>
        <p class="actions"><Link href="/login">{{ t('pages.teams.invitation.sign_in') }}</Link> <Link href="/signup">{{ t('pages.teams.invitation.sign_up') }}</Link></p>
      </template>
      <template v-else-if="user !== found.email">
        <p class="error">{{ t('pages.teams.invitation.other', { user, email: found.email }) }}</p>
        <p class="actions"><button type="button" @click="signOut">{{ t('pages.teams.invitation.sign_out') }}</button></p>
      </template>
      <p v-else class="actions">
        <button type="button" class="button" @click="accept">{{ t('pages.teams.invitation.accept') }}</button>
        <button type="button" @click="decline">{{ t('pages.teams.invitation.decline') }}</button>
      </p>
    </template>
  </Layout>
</template>
