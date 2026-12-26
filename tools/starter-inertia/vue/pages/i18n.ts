import { usePage } from '@inertiajs/vue3'
import { onMounted, ref } from 'vue'
import { translate, type Values, when } from './words'

// const t = useT(), then t('pages.notes.title').
export function useT() {
  const page = usePage()
  return (key: string, values?: Values) => translate(page.props.locale as string, page.props.words as Record<string, string>, key, values)
}

// const date = useDate(), then date(note.created_at), or date(note.created_at, true) for the time too.
export function useDate() {
  const page = usePage()
  const here = ref(false)
  onMounted(() => { here.value = true })
  return (ms: number, time = false) => when(ms, page.props.locale as string, time, here.value)
}
