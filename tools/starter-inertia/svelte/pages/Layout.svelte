<script lang="ts">
  import { t } from './i18n'
  import { Link, page, router } from '@inertiajs/svelte'
  import type { Snippet } from 'svelte'
  import { languages } from './words'

  let { title, children }: { title: string; children: Snippet } = $props()

  // Inertia changes pages without loading the document again.
  $effect(() => {
    document.documentElement.lang = page.props.locale as string
  })
</script>

<svelte:head><title>{title}</title></svelte:head>

<nav>
  <Link href="/">{t('pages.nav.home')}</Link> · <Link href="/notes">{t('pages.nav.notes')}</Link> ·
    <!-- artery:nav -->
  {#if page.props.user}
    {#if page.props.account}<a href="/account">{page.props.user}</a>{:else}{page.props.user}{/if} <button onclick={() => router.post('/auth/logout', {})}>{t('pages.nav.sign_out')}</button>
  {:else}
    <Link href="/login">{t('pages.nav.sign_in')}</Link> · <Link href="/signup">{t('pages.nav.sign_up')}</Link>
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
