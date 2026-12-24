<script lang="ts">
  import { page, router, useForm } from '@inertiajs/svelte'
  import { t } from '../i18n'
  import Layout from '../Layout.svelte'
  import { roleName, type TeamDetail } from './teams'

  let { team, me, members, invitations, roles, manages }: TeamDetail = $props()

  const invite = useForm({ email: '', role: 'member' })
  const rename = useForm({ name: '' })
  let problems = $derived(Object.values(page.props.errors ?? {}) as string[])
  let at = $derived(`/api/teams/${team.id}`)
  let owner = $derived(team.role === 'owner')
  // Another team is another form.
  $effect(() => {
    rename.name = team.name
  })

  function post(path: string, data: Record<string, string | number> = {}, sure?: string) {
    if (!sure || confirm(sure)) router.post(`${at}${path}`, data, { preserveScroll: true })
  }
  const chosen = (event: Event) => (event.target as HTMLSelectElement).value
  function sendInvitation(event: SubmitEvent) {
    event.preventDefault()
    invite.post(`${at}/invitations`, { preserveScroll: true, onSuccess: () => invite.reset() })
  }
  function save(event: SubmitEvent) {
    event.preventDefault()
    rename.post(`${at}/name`, { preserveScroll: true })
  }
</script>

<Layout title={team.name}>
  {#each problems as message}<p class="error">{message}</p>{/each}
  <p><small>{t('pages.teams.you_are', { role: roleName(t, team.role) })}</small></p>

  <h2>{t('pages.teams.members')}</h2>
  <ul>
    {#each members as one (one.user_id)}
      <li class="row">
        <span class="name">{one.email} {#if one.user_id === me}<small>{t('pages.teams.you')}</small>{/if}</span>
        {#if manages && roles.includes(one.role)}
          <select aria-label={`${t('pages.teams.role')}: ${one.email}`} value={one.role} onchange={(e) => post(`/members/${one.user_id}/role`, { role: chosen(e) })}>
            {#each roles as role}<option value={role}>{roleName(t, role)}</option>{/each}
          </select>
        {:else}
          <small>{roleName(t, one.role)}</small>
        {/if}
        {#if owner && one.user_id !== me}
          <button type="button" onclick={() => post('/owner', { member: one.user_id }, t('pages.teams.owner_sure', { who: one.email }))}>{t('pages.teams.make_owner')}</button>
        {/if}
        {#if manages && roles.includes(one.role) && one.user_id !== me}
          <button type="button" class="danger" onclick={() => post(`/members/${one.user_id}/remove`, {}, t('pages.teams.remove_sure', { who: one.email }))}>{t('pages.teams.remove')}</button>
        {/if}
      </li>
    {/each}
  </ul>

  {#if manages}
    <h2>{t('pages.teams.invite')}</h2>
    <form onsubmit={sendInvitation}>
      <label>{t('pages.teams.email')} <input bind:value={invite.email} type="email" required /></label>
      <label>{t('pages.teams.role')}
        <select bind:value={invite.role}>
          {#each roles as role}<option value={role}>{roleName(t, role)}</option>{/each}
        </select>
      </label>
      <button disabled={invite.processing}>{t('pages.teams.send')}</button>
    </form>
    {#if invitations.length}<h2>{t('pages.teams.waiting')}</h2>{/if}
    <ul>
      {#each invitations as one (one.email)}
        <li class="row">
          <span class="name">{one.email}</span> <small>{roleName(t, one.role)}</small>
          <button type="button" onclick={() => post('/invitations', { email: one.email, role: one.role })}>{t('pages.teams.again')}</button>
          <button type="button" onclick={() => post('/invitations/revoke', { email: one.email })}>{t('pages.teams.revoke')}</button>
        </li>
      {/each}
    </ul>

    <h2>{t('pages.teams.rename')}</h2>
    <form onsubmit={save}>
      <label>{t('pages.teams.name')} <input bind:value={rename.name} required maxlength="60" /></label>
      <button disabled={rename.processing}>{t('pages.teams.save')}</button>
    </form>
  {/if}

  <p class="actions">
    <button type="button" onclick={() => post('/leave', {}, t('pages.teams.leave_sure'))}>{t('pages.teams.leave')}</button>
    {#if owner}<button type="button" class="danger" onclick={() => post('/delete', {}, t('pages.teams.delete_sure'))}>{t('pages.teams.delete')}</button>{/if}
  </p>
</Layout>
