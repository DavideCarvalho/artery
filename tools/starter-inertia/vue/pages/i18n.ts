import { usePage } from '@inertiajs/vue3'
import { translate, type Values } from './words'

// const t = useT(), then t('pages.notes.title').
export function useT() {
  const page = usePage()
  return (key: string, values?: Values) => translate(page.props.locale as string, page.props.words as Record<string, string>, key, values)
}
