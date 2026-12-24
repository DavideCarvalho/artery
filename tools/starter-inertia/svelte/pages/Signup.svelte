<script lang="ts">
  import { useForm } from '@inertiajs/svelte'
  import Layout from './Layout.svelte'

  const form = useForm({ email: '', password: '' })

  function signUp(event: SubmitEvent) {
    event.preventDefault()
    form.post('/auth/signup', { onSuccess: () => form.reset() })
  }
</script>

<Layout title="Sign up">
  <form onsubmit={signUp}>
    <label>E-mail <input type="email" autocomplete="email" required bind:value={form.email} /></label>
    <label>Choose a password <input type="password" autocomplete="new-password" minlength="8" required bind:value={form.password} /></label>
    {#each Object.values(form.errors) as message}<p class="error">{message}</p>{/each}
    <button disabled={form.processing}>Sign up</button>
  </form>
  <p>E-mails are printed in the terminal while you work.</p>
</Layout>
