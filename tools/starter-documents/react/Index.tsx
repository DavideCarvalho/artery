import { Link, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import { useDate, useT } from '../i18n'
import Layout from '../Layout'
import type { DocumentsPage } from '../types'

export default function DocumentList({ documents }: DocumentsPage) {
  const t = useT()
  const date = useDate()
  const form = useForm({ title: '' })
  function start(event: FormEvent) {
    event.preventDefault()
    form.post('/documents')
  }

  return (
    <Layout title={t('pages.documents.title')}>
      <form onSubmit={start}>
        <label>{t('pages.documents.name')} <input required maxLength={120} value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} /></label>
        {form.errors.title ? <p className="error">{form.errors.title}</p> : null}
        <button disabled={form.processing}>{t('pages.documents.start')}</button>
      </form>
      {documents.rows.length === 0 ? <p>{t('pages.documents.none')}</p> : null}
      <ul>
        {documents.rows.map((one) => (
          <li key={one.id}>
            <Link href={`/documents/${one.id}`}>{one.title}</Link>
            <small>{t('pages.documents.by', { who: one.created_by, date: date(one.created_at) })}</small>
          </li>
        ))}
      </ul>
      {documents.last_page > 1 ? (
        <nav className="pages" aria-label={t('pages.crud.pages')}>
          {documents.page > 1 ? <Link href={`/documents?page=${documents.page - 1}`}>{t('pages.crud.previous')}</Link> : null}
          <span>{t('pages.crud.page', { page: documents.page, last: documents.last_page })}</span>
          {documents.page < documents.last_page ? <Link href={`/documents?page=${documents.page + 1}`}>{t('pages.crud.next')}</Link> : null}
        </nav>
      ) : null}
    </Layout>
  )
}
