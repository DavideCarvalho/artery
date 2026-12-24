import { useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useT } from './i18n'
import Layout from './Layout'

export default function Signup() {
  const form = useForm({ email: '', password: '' })
  const errors = form.errors as Record<string, string>

  const t = useT()

  function signUp(event: FormEvent) {
    event.preventDefault()
    form.post('/auth/signup', { onSuccess: () => form.reset() })
  }

  return (
    <Layout title={t('pages.signup.title')}>
      <form onSubmit={signUp}>
        <label>{t('pages.field.email')} <input type="email" autoComplete="email" required value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} /></label>
        <label>{t('pages.field.choose_password')} <input type="password" autoComplete="new-password" minLength={8} required value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} /></label>
        {Object.values(errors).map((message) => <p key={message} className="error">{message}</p>)}
        <button disabled={form.processing}>{t('pages.signup.title')}</button>
      </form>
      <p>{t('pages.signup.terminal')}</p>
    </Layout>
  )
}
