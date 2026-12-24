<script lang="ts">
  import { Link, page, useForm } from '@inertiajs/svelte'
  import { t } from '../i18n'
  import Layout from '../Layout.svelte'
  import { roleName, type TeamOf } from './teams'

  let { teams }: { teams: TeamOf[] } = $props()

  const form = useForm({ name: '' })
  let problems = $derived(Object.values(page.props.errors ?? {}) as string[])

  function create(event: SubmitEvent) {
    event.preventDefault()
    form.post('/api/teams')
  }
</script>

<Layout title={t('pages.teams.title')}>
  {#each problems as message}<p class="error">{message}</p>{/each}
  {#if !teams.length}<p>{t('pages.teams.none')}</p>{/if}
  <ul>
    {#each teams as one (one.id)}
      <li><Link href={`/teams/${one.id}`}>{one.name}</Link> <small>{roleName(t, one.role)}</small></li>
    {/each}
  </ul>
  <h2>{t('pages.teams.new')}</h2>
  <form onsubmit={create}>
    <label>{t('pages.teams.name')} <input bind:value={form.name} required maxlength="60" /></label>
    <button disabled={form.processing}>{t('pages.teams.create')}</button>
  </form>
</Layout>
