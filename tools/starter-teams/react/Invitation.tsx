import { Link, router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import type { Shared } from '../types'
import { linkToken, roleName, send, type Preview } from './teams'

export default function Invitation() {
  const user = usePage<Shared & Record<string, unknown>>().props.user
  const [token] = useState(linkToken)
  const [found, setFound] = useState<Preview | null>(null)
  const [problem, setProblem] = useState('')
  const [declined, setDeclined] = useState(false)
  const t = useT()
  useEffect(() => {
    send<Preview>('/api/invitations/look', { token }).then(setFound).catch(() => setProblem(t('pages.teams.invitation.gone')))
  }, [token])

  // Signed out here, so that the link stays in the address.
  const signOut = () => send('/auth/logout', {}).then(() => location.reload())
  const accept = () => send<{ team_id: number }>('/api/invitations/accept', { token }).then((done) => router.visit(`/teams/${done.team_id}`)).catch((e) => setProblem(e.message))
  const decline = () => send('/api/invitations/decline', { token }).then(() => setDeclined(true)).catch((e) => setProblem(e.message))

  return (
    <Layout title={t('pages.teams.invitation.title')}>
      {problem ? <p className="error">{problem}</p> : null}
      {declined ? <p role="status">{t('pages.teams.invitation.declined')}</p> : found ? (
        <>
          <p>{t('pages.teams.invitation.text', { inviter: found.inviter_email, team: found.team_name, role: roleName(t, found.role) })}</p>
          <p>{t('pages.teams.invitation.for', { email: found.email })}</p>
          {!user ? (
            <>
              <p>{t('pages.teams.invitation.signed_out')}</p>
              <p className="actions"><Link href="/login">{t('pages.teams.invitation.sign_in')}</Link> <Link href="/signup">{t('pages.teams.invitation.sign_up')}</Link></p>
            </>
          ) : user !== found.email ? (
            <>
              <p className="error">{t('pages.teams.invitation.other', { user, email: found.email })}</p>
              <p className="actions"><button type="button" onClick={signOut}>{t('pages.teams.invitation.sign_out')}</button></p>
            </>
          ) : (
            <p className="actions">
              <button type="button" className="button" onClick={accept}>{t('pages.teams.invitation.accept')}</button>
              <button type="button" onClick={decline}>{t('pages.teams.invitation.decline')}</button>
            </p>
          )}
        </>
      ) : null}
    </Layout>
  )
}
