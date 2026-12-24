import { router, useForm, usePage } from '@inertiajs/react'
import { useEffect, type FormEvent } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import { roleName, type TeamDetail } from './teams'

export default function Team({ team, me, members, invitations, roles, manages }: TeamDetail) {
  const invite = useForm({ email: '', role: 'member' })
  const rename = useForm({ name: team.name })
  const problems = Object.values(usePage().props.errors ?? {}) as string[]
  const t = useT()
  const at = `/api/teams/${team.id}`
  const owner = team.role === 'owner'
  // Another team is another form.
  useEffect(() => {
    rename.setData('name', team.name)
  }, [team.id, team.name])

  const post = (path: string, data: Record<string, string | number> = {}, sure?: string) => {
    if (!sure || confirm(sure)) router.post(`${at}${path}`, data, { preserveScroll: true })
  }
  function sendInvitation(event: FormEvent) {
    event.preventDefault()
    invite.post(`${at}/invitations`, { preserveScroll: true, onSuccess: () => invite.reset() })
  }

  return (
    <Layout title={team.name}>
      {problems.map((message) => <p key={message} className="error">{message}</p>)}
      <p><small>{t('pages.teams.you_are', { role: roleName(t, team.role) })}</small></p>

      <h2>{t('pages.teams.members')}</h2>
      <ul>
        {members.map((one) => (
          <li key={one.user_id} className="row">
            <span className="name">{one.email} {one.user_id === me ? <small>{t('pages.teams.you')}</small> : null}</span>
            {manages && roles.includes(one.role) ? (
              <select aria-label={`${t('pages.teams.role')}: ${one.email}`} value={one.role} onChange={(e) => post(`/members/${one.user_id}/role`, { role: e.target.value })}>
                {roles.map((role) => <option key={role} value={role}>{roleName(t, role)}</option>)}
              </select>
            ) : (
              <small>{roleName(t, one.role)}</small>
            )}
            {owner && one.user_id !== me ? <button type="button" onClick={() => post('/owner', { member: one.user_id }, t('pages.teams.owner_sure', { who: one.email }))}>{t('pages.teams.make_owner')}</button> : null}
            {manages && roles.includes(one.role) && one.user_id !== me ? <button type="button" className="danger" onClick={() => post(`/members/${one.user_id}/remove`, {}, t('pages.teams.remove_sure', { who: one.email }))}>{t('pages.teams.remove')}</button> : null}
          </li>
        ))}
      </ul>

      {manages ? (
        <>
          <h2>{t('pages.teams.invite')}</h2>
          <form onSubmit={sendInvitation}>
            <label>{t('pages.teams.email')} <input type="email" required value={invite.data.email} onChange={(e) => invite.setData('email', e.target.value)} /></label>
            <label>{t('pages.teams.role')}
              <select value={invite.data.role} onChange={(e) => invite.setData('role', e.target.value)}>
                {roles.map((role) => <option key={role} value={role}>{roleName(t, role)}</option>)}
              </select>
            </label>
            <button disabled={invite.processing}>{t('pages.teams.send')}</button>
          </form>
          {invitations.length > 0 ? <h2>{t('pages.teams.waiting')}</h2> : null}
          <ul>
            {invitations.map((one) => (
              <li key={one.email} className="row">
                <span className="name">{one.email}</span> <small>{roleName(t, one.role)}</small>
                <button type="button" onClick={() => post('/invitations', { email: one.email, role: one.role })}>{t('pages.teams.again')}</button>
                <button type="button" onClick={() => post('/invitations/revoke', { email: one.email })}>{t('pages.teams.revoke')}</button>
              </li>
            ))}
          </ul>

          <h2>{t('pages.teams.rename')}</h2>
          <form onSubmit={(e) => { e.preventDefault(); rename.post(`${at}/name`, { preserveScroll: true }) }}>
            <label>{t('pages.teams.name')} <input required maxLength={60} value={rename.data.name} onChange={(e) => rename.setData('name', e.target.value)} /></label>
            <button disabled={rename.processing}>{t('pages.teams.save')}</button>
          </form>
        </>
      ) : null}

      <p className="actions">
        <button type="button" onClick={() => post('/leave', {}, t('pages.teams.leave_sure'))}>{t('pages.teams.leave')}</button>
        {owner ? <button type="button" className="danger" onClick={() => post('/delete', {}, t('pages.teams.delete_sure'))}>{t('pages.teams.delete')}</button> : null}
      </p>
    </Layout>
  )
}
