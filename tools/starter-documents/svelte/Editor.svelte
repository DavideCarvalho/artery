<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { t } from '../i18n'
  import { BUTTONS, type EditorState, type OpenEditor } from './documents'

  let { room, name, write }: { room: string; name: string; write: boolean } = $props()
  let place: HTMLElement
  let now = $state<EditorState>({ status: 'connecting', people: [], active: [], write: untrack(() => write) })
  let editor: OpenEditor | undefined

  onMount(() => {
    let left = false
    import('./tiptap').then(({ openEditor }) => {
      // The reader may have gone to another page meanwhile.
      if (!left) editor = openEditor(place, room, name, t('pages.documents.text'), write, (next) => (now = next))
    })
    return () => {
      left = true
      editor?.close()
    }
  })
</script>

<div class="document-bar">
  <span aria-live="polite">{t(`pages.documents.status.${now.status}`)}</span>
  <ul class="people" aria-label={t('pages.documents.people')}>
    {#each now.people as one (one.name)}<li style:background-color={one.color}>{one.name}</li>{/each}
  </ul>
</div>
{#if !now.write && now.status !== 'refused'}<p>{t('pages.documents.read_only')}</p>{/if}
<div class="editor">
  {#if now.write}
    <div role="toolbar" aria-label={t('pages.documents.tools')}>
      {#each BUTTONS as one (one.kind)}
        <button type="button" title={t(`pages.documents.press.${one.word}`)} aria-label={t(`pages.documents.press.${one.word}`)} aria-pressed={now.active.includes(one.kind)} onclick={() => editor?.press(one.kind)}>{one.sign}</button>
      {/each}
    </div>
  {/if}
  <div bind:this={place} class="written"></div>
</div>
