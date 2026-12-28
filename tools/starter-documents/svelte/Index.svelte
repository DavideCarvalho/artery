<script lang="ts">
  import { Link, useForm } from '@inertiajs/svelte'
  import { date, t } from '../i18n'
  import Layout from '../Layout.svelte'
  import type { DocumentsPage } from '../types'

  let { documents }: DocumentsPage = $props()
  const form = useForm({ title: '' })

  function start(event: SubmitEvent) {
    event.preventDefault()
    form.post('/documents')
  }
</script>

<Layout title={t('pages.documents.title')}>
  <form onsubmit={start}>
    <label>{t('pages.documents.name')} <input bind:value={form.title} required maxlength="120" /></label>
    {#if form.errors.title}<p class="error">{form.errors.title}</p>{/if}
    <button disabled={form.processing}>{t('pages.documents.start')}</button>
  </form>
  {#if documents.rows.length === 0}<p>{t('pages.documents.none')}</p>{/if}
  <ul>
    {#each documents.rows as one (one.id)}
      <li>
        <Link href={`/documents/${one.id}`}>{one.title}</Link>
        <small>{t('pages.documents.by', { who: one.created_by, date: date(one.created_at) })}</small>
      </li>
    {/each}
  </ul>
  {#if documents.last_page > 1}
    <nav class="pages" aria-label={t('pages.crud.pages')}>
      {#if documents.page > 1}<Link href={`/documents?page=${documents.page - 1}`}>{t('pages.crud.previous')}</Link>{/if}
      <span>{t('pages.crud.page', { page: documents.page, last: documents.last_page })}</span>
      {#if documents.page < documents.last_page}<Link href={`/documents?page=${documents.page + 1}`}>{t('pages.crud.next')}</Link>{/if}
    </nav>
  {/if}
</Layout>
