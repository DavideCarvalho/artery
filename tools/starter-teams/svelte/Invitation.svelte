<script lang="ts">
  import { Link, page, router } from '@inertiajs/svelte'
  import { onMount } from 'svelte'
  import { t } from '../i18n'
  import Layout from '../Layout.svelte'
  import { linkToken, roleName, send, type Preview } from './teams'

  let user = $derived(page.props.user as string | null)
  const token = linkToken()
  let found = $state<Preview | null>(null)
  let problem = $state('')
  let declined = $state(false)
  onMount(() => {
    send<Preview>('/api/invitations/look', { token }).then((one) => (found = one)).catch(() => (problem = t('pages.teams.invitation.gone')))
  })

  // Signed out here, so that the link stays in the address.
  const signOut = () => send('/auth/logout', {}).then(() => location.reload())
  const accept = () => send<{ team_id: number }>('/api/invitations/accept', { token }).then((done) => router.visit(`/teams/${done.team_id}`)).catch((e) => (problem = e.message))
  const decline = () => send('/api/invitations/decline', { token }).then(() => (declined = true)).catch((e) => (problem = e.message))
</script>

<Layout title={t('pages.teams.invitation.title')}>
  {#if problem}<p class="error">{problem}</p>{/if}
  {#if declined}
    <p role="status">{t('pages.teams.invitation.declined')}</p>
  {:else if found}
    <p>{t('pages.teams.invitation.text', { inviter: found.inviter_email, team: found.team_name, role: roleName(t, found.role) })}</p>
    <p>{t('pages.teams.invitation.for', { email: found.email })}</p>
    {#if !user}
      <p>{t('pages.teams.invitation.signed_out')}</p>
      <p class="actions"><Link href="/login">{t('pages.teams.invitation.sign_in')}</Link> <Link href="/signup">{t('pages.teams.invitation.sign_up')}</Link></p>
    {:else if user !== found.email}
      <p class="error">{t('pages.teams.invitation.other', { user, email: found.email })}</p>
      <p class="actions"><button type="button" onclick={signOut}>{t('pages.teams.invitation.sign_out')}</button></p>
    {:else}
      <p class="actions">
        <button type="button" class="button" onclick={accept}>{t('pages.teams.invitation.accept')}</button>
        <button type="button" onclick={decline}>{t('pages.teams.invitation.decline')}</button>
      </p>
    {/if}
  {/if}
</Layout>
