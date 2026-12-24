import { Link, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import { roleName, type TeamOf } from './teams'

export default function Teams({ teams }: { teams: TeamOf[] }) {
  const form = useForm({ name: '' })
  const problems = Object.values(usePage().props.errors ?? {}) as string[]
  const t = useT()

  function create(event: FormEvent) {
    event.preventDefault()
    form.post('/api/teams')
  }

  return (
    <Layout title={t('pages.teams.title')}>
      {problems.map((message) => <p key={message} className="error">{message}</p>)}
      {teams.length === 0 ? <p>{t('pages.teams.none')}</p> : null}
      <ul>
        {teams.map((one) => (
          <li key={one.id}>
            <Link href={`/teams/${one.id}`}>{one.name}</Link> <small>{roleName(t, one.role)}</small>
          </li>
        ))}
      </ul>
      <h2>{t('pages.teams.new')}</h2>
      <form onSubmit={create}>
        <label>{t('pages.teams.name')} <input required maxLength={60} value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} /></label>
        <button disabled={form.processing}>{t('pages.teams.create')}</button>
      </form>
    </Layout>
  )
}
