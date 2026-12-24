<script lang="ts">
  import { router } from '@inertiajs/svelte'
  import { onMount } from 'svelte'
  import './bell.css'
  import { t } from './i18n'
  import { choices, choose, read, readAll, upTo, watch, type Choice, type Listed, type Notice } from './notifications'

  let listed = $state<Listed | null>(null)
  let open = $state(false)
  let mail = $state<Choice[]>([])
  let button = $state<HTMLButtonElement>()
  let unread = $derived(listed?.unread ?? 0)
  let pages = 1
  let asked = 0

  function load() {
    const mine = ++asked
    // An answer that was overtaken by a later question is dropped.
    upTo(pages).then((found) => mine === asked && (listed = found)).catch(() => {})
  }
  onMount(() => watch(load))

  function toggle() {
    if (!open) choices().then((found) => (mail = found.choices)).catch(() => {})
    open = !open
  }
  async function follow(notice: Notice) {
    await read(notice.id).catch(() => {})
    load()
    if (notice.link) {
      open = false
      router.visit(notice.link)
    }
  }
  function more() {
    pages += 1
    load()
  }
  const all = () => readAll(Math.max(...(listed?.items.map((one) => one.updated_ms) ?? [0]))).then(load)
  // The box moves at once; what the server has is shown when it answers, or again when it refuses.
  function set(name: string, email: boolean) {
    mail = mail.map((one) => (one.name === name ? { ...one, email } : one))
    choose(name, email).catch(() => choices()).then((found) => found && (mail = found.choices)).catch(() => {})
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return
    open = false
    button?.focus()
  }
</script>

<svelte:window onkeydown={escape} />

<div class="bell">
  <button bind:this={button} type="button" aria-label={t('pages.bell.count', { count: unread })} aria-expanded={open} onclick={toggle}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" /><path d="M10 20.5a2.3 2.3 0 0 0 4 0" /></svg>
    <span aria-live="polite">{unread > 0 ? unread : ''}</span>
  </button>
  {#if open}
    <section class="bell-panel" aria-label={t('pages.bell.title')}>
      {#if unread > 0}<button type="button" onclick={all}>{t('pages.bell.all')}</button>{/if}
      {#if listed && listed.items.length === 0}<p>{t('pages.bell.none')}</p>{/if}
      <ul>
        {#each listed?.items ?? [] as notice (notice.id)}
          <li class:unread={!notice.read_ms}>
            <strong>{notice.title}</strong>
            <p>{notice.body}</p>
            <small>{new Date(notice.updated_ms).toLocaleString(document.documentElement.lang || undefined)}</small>
            {#if notice.link || !notice.read_ms}
              <button type="button" onclick={() => follow(notice)}>{notice.link ? t('pages.bell.open') : t('pages.bell.read')}</button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if listed?.more}<button type="button" onclick={more}>{t('pages.bell.more')}</button>{/if}
      {#if mail.length > 0}
        <details>
          <summary>{t('pages.bell.mail')}</summary>
          {#each mail as one (one.name)}
            <label>
              <input type="checkbox" checked={one.email} disabled={one.required} onchange={(event) => set(one.name, event.currentTarget.checked)} />
              {one.label}{one.required ? ` (${t('pages.bell.always')})` : ''}
            </label>
          {/each}
        </details>
      {/if}
    </section>
  {/if}
</div>
