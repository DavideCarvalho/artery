import { Link, router, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useT } from '../i18n'
import Layout from '../Layout'
import type { DocumentPage, Shared } from '../types'
import './documents.css'
import Editor from './Editor'
import Versions from './Versions'

export default function ShowDocument({ document, room, write }: DocumentPage) {
  const t = useT()
  const { user } = usePage<Shared & Record<string, unknown>>().props
  const form = useForm({ title: document.title })
  function rename(event: FormEvent) {
    event.preventDefault()
    form.put(`/documents/${document.id}`, { preserveScroll: true })
  }
  function remove() {
    if (confirm(t('pages.documents.delete_sure'))) router.delete(`/documents/${document.id}`)
  }

  return (
    <Layout title={document.title}>
      <Editor key={room} room={room} name={String(user)} write={write} />
      <Versions key={`${room}/versions`} id={document.id} write={write} />
      {write ? (
        <>
          <h2>{t('pages.documents.rename')}</h2>
          <form onSubmit={rename}>
            <label>{t('pages.documents.name')} <input required maxLength={120} value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
            {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
            <button disabled={form.processing}>{t('pages.documents.save')}</button>
          </form>
        </>
      ) : null}
      <p className="actions">
        {write ? <button type="button" className="danger" onClick={remove}>{t('pages.documents.delete')}</button> : null}
        <Link href="/documents">{t('pages.documents.back')}</Link>
      </p>
    </Layout>
  )
}
