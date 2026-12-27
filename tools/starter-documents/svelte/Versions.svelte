<script lang="ts">
  import { onMount } from 'svelte'
  import { date, t } from '../i18n'
  import { send, type Version } from './documents'

  let { id, write }: { id: number; write: boolean } = $props()
  let versions = $state<Version[]>([])
  let shown = $state<{ id: number; html: string }>()
  let title = $state('')
  let problem = $state('')
  let at = $derived(`/documents/${id}/versions`)

  async function attempt(work: () => Promise<void>) {
    problem = ''
    try {
      await work()
    } catch (error) {
      problem = error instanceof Error && error.message ? error.message : t('pages.documents.failed')
    }
  }
  const load = async () => { versions = (await send<{ versions: Version[] }>(at)).versions }
  function keep(event: SubmitEvent) {
    event.preventDefault()
    attempt(async () => {
      await send(at, { title })
      title = ''
      await load()
    })
  }
  const look = (version: number) => attempt(async () => { shown = { id: version, html: (await send<{ html: string }>(`${at}/${version}`)).html } })
  const restore = (version: number) => attempt(async () => {
    if (!confirm(t('pages.documents.restore_sure'))) return
    versions = (await send<{ versions: Version[] }>(`${at}/${version}/restore`, {})).versions
    shown = undefined
  })
  onMount(() => { attempt(load) })
</script>

<h2>{t('pages.documents.versions')}</h2>
{#if problem}<p class="error" role="alert">{problem}</p>{/if}
{#if write}
  <form onsubmit={keep}>
    <label>{t('pages.documents.version_name')} <input bind:value={title} required maxlength="120" /></label>
    <button>{t('pages.documents.keep')}</button>
  </form>
{/if}
{#if versions.length === 0}<p>{t('pages.documents.no_versions')}</p>{/if}
<ul class="versions">
  {#each versions as one (one.id)}
    <li>
      <span>{one.title || t('pages.documents.automatic')} <small>{one.author ? t('pages.documents.by', { who: one.author, date: date(one.at_ms, true) }) : date(one.at_ms, true)}</small></span>
      <button type="button" onclick={() => look(one.id)}>{t('pages.documents.look')}</button>
      {#if shown?.id === one.id}
        <section class="version">
          <!-- The server made this HTML from the document: there is no script in it. -->
          <div class="written">{@html shown.html}</div>
          <p class="actions">
            {#if write}<button type="button" onclick={() => restore(one.id)}>{t('pages.documents.restore')}</button>{/if}
            <button type="button" onclick={() => (shown = undefined)}>{t('pages.documents.close')}</button>
          </p>
        </section>
      {/if}
    </li>
  {/each}
</ul>
