<script lang="ts">
  import { t } from './i18n'
  import { useForm } from '@inertiajs/svelte'
  import Layout from './Layout.svelte'

  const form = useForm({ email: '', password: '' })

  function signUp(event: SubmitEvent) {
    event.preventDefault()
    form.post('/auth/signup', { onSuccess: () => form.reset() })
  }
</script>

<Layout title={t('pages.signup.title')}>
  <form onsubmit={signUp}>
    <label>{t('pages.field.email')} <input type="email" autocomplete="email" required bind:value={form.email} /></label>
    <label>{t('pages.field.choose_password')} <input type="password" autocomplete="new-password" minlength="8" required bind:value={form.password} /></label>
    {#each Object.values(form.errors) as message}<p class="error">{message}</p>{/each}
    <button disabled={form.processing}>{t('pages.signup.title')}</button>
  </form>
  <p>{t('pages.signup.terminal')}</p>
</Layout>
