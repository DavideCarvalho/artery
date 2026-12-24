<script lang="ts">
  import { page, useForm } from '@inertiajs/svelte'
  import { onMount } from 'svelte'
  import Layout from './Layout.svelte'
  import { problem, providers, type Provider } from './providers'

  const form = useForm({ email: '', password: '' })
  const forgot = useForm({ email: '' })
  const wrong = problem()
  let others = $state<Provider[]>([])
  onMount(async () => {
    if (page.props.account) others = await providers()
  })

  function signIn(event: SubmitEvent) {
    event.preventDefault()
    form.post('/auth/login')
  }

  function remind(event: SubmitEvent) {
    event.preventDefault()
    forgot.post('/auth/password/forgot')
  }
</script>

<Layout title="Sign in">
  {#if wrong}<p class="error">{wrong}</p>{/if}
  {#each others as one}<p><a href={`/auth/oauth/${one.name}`}>Sign in with {one.label}</a></p>{/each}
  <form onsubmit={signIn}>
    <label>E-mail <input type="email" autocomplete="email" required bind:value={form.email} /></label>
    <label>Password <input type="password" autocomplete="current-password" minlength="8" required bind:value={form.password} /></label>
    {#each Object.values(form.errors) as message}<p class="error">{message}</p>{/each}
    <button disabled={form.processing}>Sign in</button>
  </form>
  <h2>Forgot the password?</h2>
  <form onsubmit={remind}>
    <label>E-mail <input type="email" autocomplete="email" required bind:value={forgot.email} /></label>
    <button disabled={forgot.processing}>Send me a link</button>
  </form>
</Layout>
