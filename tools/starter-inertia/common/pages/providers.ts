// The providers to sign in with, when the app has any (see account.blood), and why one did not work.
export interface Provider {
  name: string
  label: string
}

export async function providers(): Promise<Provider[]> {
  const answer = await fetch('/auth/options')
  return answer.ok ? (await answer.json()).providers : []
}

const known = ['cancelled', 'expired', 'link_first', 'unverified', 'refused', 'wait', 'failed']

// The message key of why signing in with a provider did not work, or ''. It is after the `#`,
// which the server never sees: ask once the page is in the browser.
export function problem(): string {
  const why = new URLSearchParams(location.hash.slice(1)).get('error') ?? ''
  return known.includes(why) ? `pages.problem.${why}` : ''
}
