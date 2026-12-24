<script lang="ts">
  import { t } from './i18n'
  import { Link, page, router } from '@inertiajs/svelte'
  import type { Snippet } from 'svelte'
  import Bell from './Bell.svelte'
  import { setLanguage, type Language } from './words'

  let { title, children }: { title: string; children: Snippet } = $props()

  const languages = $derived(page.props.languages as Language[])

  // Inertia changes pages without loading the document again.
  $effect(() => {
    setLanguage(page.props.locale as string)
  })
</script>

<svelte:head><title>{title}</title></svelte:head>

<nav class="menu">
  <Link href="/">{t('pages.nav.home')}</Link>
  <Link href="/notes">{t('pages.nav.notes')}</Link>
  <!-- artery:nav -->
  {#if page.props.user}
    <span class="who">
      {#if page.props.account}<a href="/account">{page.props.user}</a>{:else}<span>{page.props.user}</span>{/if}
      {#key page.props.locale}<Bell />{/key}
      <button onclick={() => router.post('/auth/logout', {})}>{t('pages.nav.sign_out')}</button>
    </span>
  {:else}
    <span class="who">
      <Link href="/login">{t('pages.nav.sign_in')}</Link>
      <Link href="/signup">{t('pages.nav.sign_up')}</Link>
    </span>
  {/if}
</nav>
{#if page.flash.message}<p role="status">{page.flash.message}</p>{/if}
<h1>{title}</h1>
{@render children()}
<p class="languages">
  {#each languages as one (one.locale)}
    <button lang={one.locale} aria-pressed={one.locale === page.props.locale} onclick={() => router.post('/language', { locale: one.locale })}>{one.name}</button>
  {/each}
</p>
