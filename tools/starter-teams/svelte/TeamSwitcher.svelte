<script lang="ts">
  import { Link, page, router } from '@inertiajs/svelte'
  import { t } from '../i18n'
  import './teams.css'
  import { send, teamInPath, type TeamOf } from './teams'

  // The teams of who is signed in, in the menu. The team of a page is in its address.
  let teams = $state<TeamOf[]>([])
  let user = $derived(page.props.user as string | null)
  let here = $derived(teamInPath(page.url))

  // Asked again after each page: a team may have been made, joined or left.
  $effect(() => {
    page.props
    if (user) send<{ teams: TeamOf[] }>('/api/teams').then((found) => (teams = found.teams)).catch(() => {})
    else teams = []
  })
  const go = (event: Event) => router.visit(`/teams/${(event.target as HTMLSelectElement).value}`)
</script>

{#if user}
  <span class="team-switch">
    <Link href="/teams">{t('pages.teams.title')}</Link>
    {#if teams.length}
      <select aria-label={t('pages.teams.switch')} value={here} onchange={go}>
        {#if !teams.some((one) => one.id === here)}<option value={here} disabled>{t('pages.teams.choose')}</option>{/if}
        {#each teams as one (one.id)}<option value={one.id}>{one.name}</option>{/each}
      </select>
    {/if}
  </span>
{/if}
