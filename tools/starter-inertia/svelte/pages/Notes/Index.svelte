<script lang="ts">
  import { t } from '../i18n'
  import { Link, router, useForm } from '@inertiajs/svelte'
  import Layout from '../Layout.svelte'
  import type { NotesPage } from '../types'

  let { notes }: NotesPage = $props()

  // The name keeps what was typed across a hot reload, and across back and forward.
  const form = useForm('new note', { title: '', body: '' })

  function write(event: SubmitEvent) {
    event.preventDefault()
    form.post('/notes', { onSuccess: () => form.reset() })
  }
</script>

<Layout title={t('pages.notes.title')}>
  <form onsubmit={write}>
    <label>{t('pages.field.title')} <input bind:value={form.title} /></label>
    {#if form.errors.title}<p class="error">{form.errors.title}</p>{/if}
    <label>{t('pages.field.body')} <textarea bind:value={form.body}></textarea></label>
    <button disabled={form.processing}>{t('pages.notes.save')}</button>
  </form>
  <p>{t('pages.notes.count', { count: notes.length })}</p>
  <ul>
    {#each notes as note (note.id)}
      <li>
        <Link href={`/notes/${note.id}`}>{note.title}</Link>
        <button onclick={() => router.delete(`/notes/${note.id}`)}>{t('pages.notes.delete')}</button>
      </li>
    {/each}
  </ul>
</Layout>
