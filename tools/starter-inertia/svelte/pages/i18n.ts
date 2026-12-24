import { page } from '@inertiajs/svelte'
import { translate, type Values } from './words'

// t('pages.notes.title'), in a template or a $derived.
export function t(key: string, values?: Values): string {
  return translate(page.props.locale as string, page.props.words as Record<string, string>, key, values)
}
