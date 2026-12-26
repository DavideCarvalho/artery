<script lang="ts">
  import { t } from './i18n'
  import { page, useForm } from '@inertiajs/svelte'
  import { onMount } from 'svelte'
  import Layout from './Layout.svelte'
  import { passkeySignIn, supported } from './passkeys'
  import { problem, providers, type Provider } from './providers'

  const form = useForm({ email: '', password: '' })
  const forgot = useForm({ email: '' })
  let wrong = $state('')
  onMount(() => { wrong = problem() })
  let others = $state<Provider[]>([])
  onMount(async () => {
    if (page.props.account) others = await providers()
  })

  // Passkeys: see passkeys.ts.
  let offered = $state(false)
  let passkeyProblem = $state('')
  const passkeys = passkeySignIn((key) => { passkeyProblem = key })
  onMount(() => {
    offered = supported()
    passkeys.autofill()
    return passkeys.stop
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

<Layout title={t('pages.login.title')}>
  {#if wrong}<p class="error">{t(wrong)}</p>{/if}
  {#if passkeyProblem}<p class="error">{t(passkeyProblem)}</p>{/if}
  {#if offered}<p><button type="button" onclick={passkeys.press}>{t('pages.login.passkey')}</button></p>{/if}
  {#each others as one}<p><a href={`/auth/oauth/${one.name}`}>{t('pages.login.with', { label: one.label })}</a></p>{/each}
  <form onsubmit={signIn}>
    <label>{t('pages.field.email')} <input type="email" autocomplete="username webauthn" required bind:value={form.email} /></label>
    <label>{t('pages.field.password')} <input type="password" autocomplete="current-password" minlength="8" required bind:value={form.password} /></label>
    {#each Object.values(form.errors) as message}<p class="error">{message}</p>{/each}
    <button disabled={form.processing}>{t('pages.login.title')}</button>
  </form>
  <h2>{t('pages.login.forgot')}</h2>
  <form onsubmit={remind}>
    <label>{t('pages.field.email')} <input type="email" autocomplete="email" required bind:value={forgot.email} /></label>
    <button disabled={forgot.processing}>{t('pages.login.send_link')}</button>
  </form>
</Layout>
