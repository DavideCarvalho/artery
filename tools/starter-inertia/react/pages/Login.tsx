import { useForm, usePage } from '@inertiajs/react'
import { useEffect, useState, type FormEvent } from 'react'
import { useT } from './i18n'
import Layout from './Layout'
import { passkeySignIn, supported } from './passkeys'
import { problem, providers, type Provider } from './providers'
import type { Shared } from './types'

export default function Login() {
  const form = useForm({ email: '', password: '' })
  const forgot = useForm({ email: '' })
  const errors = form.errors as Record<string, string>
  const { account } = usePage<Shared & Record<string, unknown>>().props
  const [others, setOthers] = useState<Provider[]>([])
  useEffect(() => {
    if (account) providers().then(setOthers)
  }, [account])

  const [wrong, setWrong] = useState('')
  useEffect(() => setWrong(problem()), [])

  // Passkeys: see passkeys.ts.
  const [passkeyProblem, setPasskeyProblem] = useState('')
  const [passkeys, setPasskeys] = useState<ReturnType<typeof passkeySignIn> | null>(null)
  useEffect(() => {
    if (!supported()) return
    const one = passkeySignIn(setPasskeyProblem)
    setPasskeys(one)
    one.autofill()
    return one.stop
  }, [])

  const t = useT()

  function signIn(event: FormEvent) {
    event.preventDefault()
    form.post('/auth/login')
  }

  return (
    <Layout title={t('pages.login.title')}>
      {wrong ? <p className="error">{t(wrong)}</p> : null}
      {passkeyProblem ? <p className="error">{t(passkeyProblem)}</p> : null}
      {passkeys ? <p><button type="button" onClick={passkeys.press}>{t('pages.login.passkey')}</button></p> : null}
      {others.map((one) => <p key={one.name}><a href={`/auth/oauth/${one.name}`}>{t('pages.login.with', { label: one.label })}</a></p>)}
      <form onSubmit={signIn}>
        <label>{t('pages.field.email')} <input type="email" autoComplete="username webauthn" required value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} /></label>
        <label>{t('pages.field.password')} <input type="password" autoComplete="current-password" minLength={8} required value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} /></label>
        {Object.values(errors).map((message) => <p key={message} className="error">{message}</p>)}
        <button disabled={form.processing}>{t('pages.login.title')}</button>
      </form>
      <h2>{t('pages.login.forgot')}</h2>
      <form onSubmit={(e) => { e.preventDefault(); forgot.post('/auth/password/forgot') }}>
        <label>{t('pages.field.email')} <input type="email" autoComplete="email" required value={forgot.data.email} onChange={(e) => forgot.setData('email', e.target.value)} /></label>
        <button disabled={forgot.processing}>{t('pages.login.send_link')}</button>
      </form>
    </Layout>
  )
}
