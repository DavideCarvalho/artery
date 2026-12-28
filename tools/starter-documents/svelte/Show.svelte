<script lang="ts">
  import { Link, page, router, useForm } from '@inertiajs/svelte'
  import { untrack } from 'svelte'
  import { t } from '../i18n'
  import Layout from '../Layout.svelte'
  import type { DocumentPage } from '../types'
  import './documents.css'
  import Editor from './Editor.svelte'
  import Versions from './Versions.svelte'

  let { document, room, write }: DocumentPage = $props()
  const form = useForm({ title: untrack(() => document.title) })

  function rename(event: SubmitEvent) {
    event.preventDefault()
    form.put(`/documents/${document.id}`, { preserveScroll: true })
  }
  function remove() {
    if (confirm(t('pages.documents.delete_sure'))) router.delete(`/documents/${document.id}`)
  }
</script>

<Layout title={document.title}>
  {#key room}
    <Editor {room} name={String(page.props.user)} {write} />
    <Versions id={document.id} {write} />
  {/key}
  {#if write}
    <h2>{t('pages.documents.rename')}</h2>
    <form onsubmit={rename}>
      <label>{t('pages.documents.name')} <input bind:value={form.title} required maxlength="120" /></label>
      {#if form.errors.title}<p class="error">{form.errors.title}</p>{/if}
      <button disabled={form.processing}>{t('pages.documents.save')}</button>
    </form>
  {/if}
  <p class="actions">
    {#if write}<button type="button" class="danger" onclick={remove}>{t('pages.documents.delete')}</button>{/if}
    <Link href="/documents">{t('pages.documents.back')}</Link>
  </p>
</Layout>
