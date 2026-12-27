import { useEffect, useState, type FormEvent } from 'react'
import { useDate, useT } from '../i18n'
import { send, type Version } from './documents'

export default function Versions({ id, write }: { id: number; write: boolean }) {
  const t = useT()
  const date = useDate()
  const [versions, setVersions] = useState<Version[]>([])
  const [shown, setShown] = useState<{ id: number; html: string }>()
  const [title, setTitle] = useState('')
  const [problem, setProblem] = useState('')
  const at = `/documents/${id}/versions`

  async function attempt(work: () => Promise<void>) {
    setProblem('')
    try {
      await work()
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : t('pages.documents.failed'))
    }
  }
  const load = async () => setVersions((await send<{ versions: Version[] }>(at)).versions)
  const keep = (event: FormEvent) => {
    event.preventDefault()
    attempt(async () => {
      await send(at, { title })
      setTitle('')
      await load()
    })
  }
  const look = (version: number) => attempt(async () => setShown({ id: version, html: (await send<{ html: string }>(`${at}/${version}`)).html }))
  const restore = (version: number) => attempt(async () => {
    if (!confirm(t('pages.documents.restore_sure'))) return
    setVersions((await send<{ versions: Version[] }>(`${at}/${version}/restore`, {})).versions)
    setShown(undefined)
  })
  useEffect(() => {
    attempt(load)
  }, [id])

  return (
    <>
      <h2>{t('pages.documents.versions')}</h2>
      {problem ? <p className="error" role="alert">{problem}</p> : null}
      {write ? (
        <form onSubmit={keep}>
          <label>{t('pages.documents.version_name')} <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <button>{t('pages.documents.keep')}</button>
        </form>
      ) : null}
      {versions.length === 0 ? <p>{t('pages.documents.no_versions')}</p> : null}
      <ul className="versions">
        {versions.map((one) => (
          <li key={one.id}>
            <span>{one.title || t('pages.documents.automatic')} <small>{one.author ? t('pages.documents.by', { who: one.author, date: date(one.at_ms, true) }) : date(one.at_ms, true)}</small></span>
            <button type="button" onClick={() => look(one.id)}>{t('pages.documents.look')}</button>
            {shown?.id === one.id ? (
              <section className="version">
                {/* The server made this HTML from the document: there is no script in it. */}
                <div className="written" dangerouslySetInnerHTML={{ __html: shown.html }} />
                <p className="actions">
                  {write ? <button type="button" onClick={() => restore(one.id)}>{t('pages.documents.restore')}</button> : null}
                  <button type="button" onClick={() => setShown(undefined)}>{t('pages.documents.close')}</button>
                </p>
              </section>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  )
}
