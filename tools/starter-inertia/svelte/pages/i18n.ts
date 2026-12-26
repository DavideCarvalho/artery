import { page } from '@inertiajs/svelte'
import { translate, type Values, when } from './words'

// t('pages.notes.title'), in a template or a $derived.
export function t(key: string, values?: Values): string {
  return translate(page.props.locale as string, page.props.words as Record<string, string>, key, values)
}

// date(note.created_at), or date(note.created_at, true) for the time too.
export const date = (ms: number, time = false) => when(ms, page.props.locale as string, time, typeof window !== 'undefined')
