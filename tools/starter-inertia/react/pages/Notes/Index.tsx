import { Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import type { NotesPage } from '../types'

export default function Index({ notes }: NotesPage) {
  const form = useForm({ title: '', body: '' })

  const t = useT()

  function write(event: FormEvent) {
    event.preventDefault()
    form.post('/notes', { onSuccess: () => form.reset() })
  }

  return (
    <Layout title={t('pages.notes.title')}>
      <form onSubmit={write}>
        <label>{t('pages.field.title')} <input value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
        {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
        <label>{t('pages.field.body')} <textarea value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} /></label>
        <button disabled={form.processing}>{t('pages.notes.save')}</button>
      </form>
      <p>{t('pages.notes.count', { count: notes.length })}</p>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <Link href={`/notes/${note.id}`}>{note.title}</Link>{' '}
            <button onClick={() => router.delete(`/notes/${note.id}`)}>{t('pages.notes.delete')}</button>
          </li>
        ))}
      </ul>
    </Layout>
  )
}
