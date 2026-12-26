import { usePage } from '@inertiajs/react'
import { useSyncExternalStore } from 'react'
import type { Shared } from './types'
import { translate, type Values, when } from './words'

// const t = useT(), then t('pages.notes.title').
export function useT() {
  const { locale, words } = usePage<Shared & Record<string, unknown>>().props
  return (key: string, values?: Values) => translate(locale, words, key, values)
}

const never = () => () => {}

// const date = useDate(), then date(note.created_at), or date(note.created_at, true) for the time too.
export function useDate() {
  const { locale } = usePage<Shared & Record<string, unknown>>().props
  const here = useSyncExternalStore(never, () => true, () => false)
  return (ms: number, time = false) => when(ms, locale, time, here)
}
