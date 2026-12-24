import { useForm, usePage } from '@inertiajs/react'
import { useEffect, useState, type FormEvent } from 'react'
import Layout from './Layout'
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

  function signIn(event: FormEvent) {
    event.preventDefault()
    form.post('/auth/login')
  }

  return (
    <Layout title="Sign in">
      {problem() ? <p className="error">{problem()}</p> : null}
      {others.map((one) => <p key={one.name}><a href={`/auth/oauth/${one.name}`}>Sign in with {one.label}</a></p>)}
      <form onSubmit={signIn}>
        <label>E-mail <input type="email" autoComplete="email" required value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} /></label>
        <label>Password <input type="password" autoComplete="current-password" minLength={8} required value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} /></label>
        {Object.values(errors).map((message) => <p key={message} className="error">{message}</p>)}
        <button disabled={form.processing}>Sign in</button>
      </form>
      <h2>Forgot the password?</h2>
      <form onSubmit={(e) => { e.preventDefault(); forgot.post('/auth/password/forgot') }}>
        <label>E-mail <input type="email" autoComplete="email" required value={forgot.data.email} onChange={(e) => forgot.setData('email', e.target.value)} /></label>
        <button disabled={forgot.processing}>Send me a link</button>
      </form>
    </Layout>
  )
}
