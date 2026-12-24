import { useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import Layout from './Layout'

export default function Signup() {
  const form = useForm({ email: '', password: '' })
  const errors = form.errors as Record<string, string>

  function signUp(event: FormEvent) {
    event.preventDefault()
    form.post('/auth/signup', { onSuccess: () => form.reset() })
  }

  return (
    <Layout title="Sign up">
      <form onSubmit={signUp}>
        <label>E-mail <input type="email" autoComplete="email" required value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} /></label>
        <label>Choose a password <input type="password" autoComplete="new-password" minLength={8} required value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} /></label>
        {Object.values(errors).map((message) => <p key={message} className="error">{message}</p>)}
        <button disabled={form.processing}>Sign up</button>
      </form>
      <p>E-mails are printed in the terminal while you work.</p>
    </Layout>
  )
}
