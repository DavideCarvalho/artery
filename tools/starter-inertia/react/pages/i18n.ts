import { usePage } from '@inertiajs/react'
import type { Shared } from './types'
import { translate, type Values } from './words'

// const t = useT(), then t('pages.notes.title').
export function useT() {
  const { locale, words } = usePage<Shared & Record<string, unknown>>().props
  return (key: string, values?: Values) => translate(locale, words, key, values)
}
