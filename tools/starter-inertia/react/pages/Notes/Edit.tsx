import { useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import Layout from '../Layout'
import type { NotePage } from '../types'

export default function Edit({ note }: NotePage) {
  const form = useForm({ title: note.title, body: note.body })

  function change(event: FormEvent) {
    event.preventDefault()
    form.put(`/notes/${note.id}`)
  }

  return (
    <Layout title="Change a note">
      <form onSubmit={change}>
        <label>Title <input value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
        {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
        <label>Body <textarea value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} /></label>
        <button disabled={form.processing}>Save</button>
      </form>
    </Layout>
  )
}
