// What the bell shows, and the stream that says when to ask again. The stream carries nothing:
// the answers come from the routes, for whoever is signed in.

export interface Notice {
  id: number
  title: string
  body: string
  link: string
  count: number
  updated_ms: number
  read_ms: number
}

export interface Listed {
  items: Notice[]
  unread: number
  page: number
  more: boolean
}

export interface Choice {
  name: string
  label: string
  email: boolean
  required: boolean
}

async function ask<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  const answer = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!answer.ok) throw new Error(`${answer.status}`)
  return answer.json()
}

export const list = (page: number) => ask<Listed>('GET', `/notifications?page=${page}`)
export const read = (id: number) => ask('POST', `/notifications/${id}/read`, {})
export const readAll = (seen: number) => ask('POST', '/notifications/read', { seen })
export const choices = () => ask<{ choices: Choice[] }>('GET', '/notifications/preferences')
export const choose = (name: string, email: boolean) => ask<{ choices: Choice[] }>('PUT', '/notifications/preferences', { name, email })

// The first `pages` pages as one list.
export async function upTo(pages: number): Promise<Listed> {
  const all = await list(1)
  for (let page = 2; page <= pages && all.more; page++) {
    const next = await list(page)
    all.items.push(...next.items.filter((one) => !all.items.some((held) => held.id === one.id)))
    all.more = next.more
  }
  return all
}

// Calls `changed` now, whenever the server says so, and after anything that may have lost a
// word from it: a reconnection, a tab shown again, the network back, a laptop that slept.
export function watch(changed: () => void): () => void {
  let source: EventSource | null = null
  let ticked = Date.now()
  const close = () => {
    source?.close()
    source = null
  }
  const open = () => {
    close()
    // A hidden tab holds no connection: a browser allows only a few.
    if (document.visibilityState === 'hidden') return
    source = new EventSource('/notifications/stream')
    source.onopen = changed
    source.onmessage = changed
  }
  const again = () => {
    open()
    changed()
  }
  const shown = () => (document.visibilityState === 'hidden' ? close() : again())
  const tick = setInterval(() => {
    const slept = Date.now() - ticked > 45_000
    ticked = Date.now()
    if (document.visibilityState === 'hidden') return
    // Without a stream, this is how the bell still learns, twice a minute.
    if (slept || source?.readyState !== EventSource.OPEN) again()
  }, 30_000)
  document.addEventListener('visibilitychange', shown)
  window.addEventListener('online', again)
  again()
  return () => {
    clearInterval(tick)
    document.removeEventListener('visibilitychange', shown)
    window.removeEventListener('online', again)
    close()
  }
}
