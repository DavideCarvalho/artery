// The providers to sign in with, when the app has any (see account.blood), and why one did not work.
export interface Provider {
  name: string
  label: string
}

export async function providers(): Promise<Provider[]> {
  const answer = await fetch('/auth/options')
  return answer.ok ? (await answer.json()).providers : []
}

const why: Record<string, string> = {
  cancelled: 'Signing in was cancelled.',
  expired: 'That took too long, or was started in another browser. Try again.',
  link_first: 'There is an account with this address. Sign in with its password, then link the provider on your account page.',
  unverified: 'The provider did not verify your e-mail address.',
  refused: 'That account cannot be used here.',
  wait: 'Too many tries. Wait a while.',
  failed: 'Signing in did not work. Try again.',
}

export function problem(): string {
  return why[new URLSearchParams(location.hash.slice(1)).get('error') ?? ''] ?? ''
}
