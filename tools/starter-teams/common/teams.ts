// Written by `artery make:teams`: what the pages of teams share.
export interface TeamOf { id: number; name: string; role: string }
export interface Member { user_id: number; email: string; role: string; since_ms: number }
export interface Invitation { email: string; role: string; expires_ms: number }
export interface TeamDetail {
  team: TeamOf
  me: number
  members: Member[]
  invitations: Invitation[]
  roles: string[]
  manages: boolean
}
export interface Preview { team_id: number; team_name: string; email: string; role: string; inviter_email: string }

/** A JSON request to the app, from a page that is not an Inertia form. */
export async function send<T>(path: string, body?: unknown): Promise<T> {
  const answer = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const said = await answer.json()
  if (!answer.ok) throw new Error(said.errors?.[0]?.message ?? said.message ?? answer.statusText)
  return said as T
}

/** The token of an invitation's link: after the `#`, which a browser sends to no server. */
// Nothing on the server, which never sees what is after the `#`.
export const linkToken = () => (typeof location === 'undefined' ? '' : new URLSearchParams(location.hash.slice(1)).get('token') ?? '')

/** The team in the address of this page, or 0. */
export const teamInPath = (path: string) => Number(/^\/teams\/(\d+)/.exec(path)?.[1] ?? 0)

/** A role's name in the reader's language, or as it is. */
export function roleName(t: (key: string) => string, role: string) {
  const key = `pages.teams.roles.${role}`
  const found = t(key)
  return found === key ? role : found
}
