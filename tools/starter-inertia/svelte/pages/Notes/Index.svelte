<script lang="ts">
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

<Layout title="Notes">
  <form onsubmit={write}>
    <label>Title <input bind:value={form.title} /></label>
    {#if form.errors.title}<p class="error">{form.errors.title}</p>{/if}
    <label>Body <textarea bind:value={form.body}></textarea></label>
    <button disabled={form.processing}>Save</button>
  </form>
  <ul>
    {#each notes as note (note.id)}
      <li>
        <Link href={`/notes/${note.id}`}>{note.title}</Link>
        <button onclick={() => router.delete(`/notes/${note.id}`)}>Delete</button>
      </li>
    {/each}
  </ul>
</Layout>
