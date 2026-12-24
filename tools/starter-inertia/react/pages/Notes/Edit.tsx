import { useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import type { NotePage } from '../types'

export default function Edit({ note }: NotePage) {
  const form = useForm({ title: note.title, body: note.body })

  const t = useT()

  function change(event: FormEvent) {
    event.preventDefault()
    form.put(`/notes/${note.id}`)
  }

  return (
    <Layout title={t('pages.notes.change')}>
      <form onSubmit={change}>
        <label>{t('pages.field.title')} <input value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
        {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
        <label>{t('pages.field.body')} <textarea value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} /></label>
        <button disabled={form.processing}>{t('pages.notes.save')}</button>
      </form>
    </Layout>
  )
}
