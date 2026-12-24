<script lang="ts">
  import { Link, page, router } from '@inertiajs/svelte'
  import type { Snippet } from 'svelte'

  let { title, children }: { title: string; children: Snippet } = $props()
</script>

<svelte:head><title>{title}</title></svelte:head>

<nav>
  <Link href="/">Home</Link> · <Link href="/notes">Notes</Link> ·
    <!-- artery:nav -->
  {#if page.props.user}
    {#if page.props.account}<a href="/account">{page.props.user}</a>{:else}{page.props.user}{/if} <button onclick={() => router.post('/auth/logout', {})}>Sign out</button>
  {:else}
    <Link href="/login">Sign in</Link> · <Link href="/signup">Sign up</Link>
  {/if}
</nav>
{#if page.flash.message}<p role="status">{page.flash.message}</p>{/if}
<h1>{title}</h1>
{@render children()}
