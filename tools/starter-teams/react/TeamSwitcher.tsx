import { Link, router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import type { Shared } from '../types'
import './teams.css'
import { send, teamInPath, type TeamOf } from './teams'

// The teams of who is signed in, in the menu. The team of a page is in its address.
export default function TeamSwitcher() {
  const page = usePage<Shared & Record<string, unknown>>()
  const [teams, setTeams] = useState<TeamOf[]>([])
  const t = useT()
  const user = page.props.user
  // Asked again after each page: a team may have been made, joined or left.
  useEffect(() => {
    if (user) send<{ teams: TeamOf[] }>('/api/teams').then((found) => setTeams(found.teams)).catch(() => {})
    else setTeams([])
  }, [user, page])
  if (!user) return null
  const here = teamInPath(page.url)
  return (
    <span className="team-switch">
      <Link href="/teams">{t('pages.teams.title')}</Link>
      {teams.length > 0 ? (
        <select aria-label={t('pages.teams.switch')} value={here} onChange={(e) => router.visit(`/teams/${e.target.value}`)}>
          {teams.some((one) => one.id === here) ? null : <option value={here} disabled>{t('pages.teams.choose')}</option>}
          {teams.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
        </select>
      ) : null}
    </span>
  )
}
