import { router } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import './bell.css'
import { useT } from './i18n'
import { choices, choose, read, readAll, upTo, watch, type Choice, type Listed, type Notice } from './notifications'

export default function Bell() {
  const t = useT()
  const [listed, setListed] = useState<Listed | null>(null)
  const [open, setOpen] = useState(false)
  const [mail, setMail] = useState<Choice[]>([])
  const pages = useRef(1)
  const asked = useRef(0)
  const button = useRef<HTMLButtonElement>(null)

  const load = () => {
    const mine = ++asked.current
    // An answer that was overtaken by a later question is dropped.
    upTo(pages.current).then((found) => mine === asked.current && setListed(found)).catch(() => {})
  }
  useEffect(() => watch(load), [])
  // Also when the button that had the focus is gone, as after "Mark all as read".
  useEffect(() => {
    if (!open) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open])

  const toggle = () => {
    if (!open) choices().then((found) => setMail(found.choices)).catch(() => {})
    setOpen(!open)
  }
  const follow = async (notice: Notice) => {
    await read(notice.id).catch(() => {})
    load()
    if (notice.link) {
      setOpen(false)
      router.visit(notice.link)
    }
  }
  const more = () => {
    pages.current += 1
    load()
  }
  const all = () => readAll(Math.max(...(listed?.items.map((one) => one.updated_ms) ?? [0]))).then(load)
  // The box moves at once; what the server has is shown when it answers, or again when it refuses.
  const set = (name: string, email: boolean) => {
    setMail((now) => now.map((one) => (one.name === name ? { ...one, email } : one)))
    choose(name, email).catch(() => choices()).then((found) => found && setMail(found.choices)).catch(() => {})
  }
  const unread = listed?.unread ?? 0

  return (
    <div className="bell">
      <button ref={button} type="button" aria-label={t('pages.bell.count', { count: unread })} aria-expanded={open} onClick={toggle}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" /><path d="M10 20.5a2.3 2.3 0 0 0 4 0" /></svg>
        <span aria-live="polite">{unread > 0 ? unread : ''}</span>
      </button>
      {open ? (
        <section className="bell-panel" aria-label={t('pages.bell.title')}>
          {unread > 0 ? <button type="button" onClick={all}>{t('pages.bell.all')}</button> : null}
          {listed && listed.items.length === 0 ? <p>{t('pages.bell.none')}</p> : null}
          <ul>
            {listed?.items.map((notice) => (
              <li key={notice.id} className={notice.read_ms ? '' : 'unread'}>
                <strong>{notice.title}</strong>
                <p>{notice.body}</p>
                <small>{new Date(notice.updated_ms).toLocaleString(document.documentElement.lang || undefined)}</small>{' '}
                {notice.link || !notice.read_ms ? (
                  <button type="button" onClick={() => follow(notice)}>{notice.link ? t('pages.bell.open') : t('pages.bell.read')}</button>
                ) : null}
              </li>
            ))}
          </ul>
          {listed?.more ? <button type="button" onClick={more}>{t('pages.bell.more')}</button> : null}
          {mail.length > 0 ? (
            <details>
              <summary>{t('pages.bell.mail')}</summary>
              {mail.map((one) => (
                <label key={one.name}>
                  <input type="checkbox" checked={one.email} disabled={one.required} onChange={(event) => set(one.name, event.target.checked)} />
                  {one.label}
                  {one.required ? ` (${t('pages.bell.always')})` : ''}
                </label>
              ))}
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
