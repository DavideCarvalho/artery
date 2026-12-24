import { Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import Layout from '../Layout'
import type { NotesPage } from '../types'

export default function Index({ notes }: NotesPage) {
  const form = useForm({ title: '', body: '' })

  function write(event: FormEvent) {
    event.preventDefault()
    form.post('/notes', { onSuccess: () => form.reset() })
  }

  return (
    <Layout title="Notes">
      <form onSubmit={write}>
        <label>Title <input value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
        {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
        <label>Body <textarea value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} /></label>
        <button disabled={form.processing}>Save</button>
      </form>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <Link href={`/notes/${note.id}`}>{note.title}</Link>{' '}
            <button onClick={() => router.delete(`/notes/${note.id}`)}>Delete</button>
          </li>
        ))}
      </ul>
    </Layout>
  )
}
