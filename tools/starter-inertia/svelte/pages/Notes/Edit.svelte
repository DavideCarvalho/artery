<script lang="ts">
  import { t } from '../i18n'
  import { useForm } from '@inertiajs/svelte'
  import { untrack } from 'svelte'
  import Layout from '../Layout.svelte'
  import type { NotePage } from '../types'

  let { note }: NotePage = $props()

  const form = useForm(untrack(() => ({ title: note.title, body: note.body })))

  function change(event: SubmitEvent) {
    event.preventDefault()
    form.put(`/notes/${note.id}`)
  }
</script>

<Layout title={t('pages.notes.change')}>
  <form onsubmit={change}>
    <label>{t('pages.field.title')} <input bind:value={form.title} /></label>
    {#if form.errors.title}<p class="error">{form.errors.title}</p>{/if}
    <label>{t('pages.field.body')} <textarea bind:value={form.body}></textarea></label>
    <button disabled={form.processing}>{t('pages.notes.save')}</button>
  </form>
</Layout>
