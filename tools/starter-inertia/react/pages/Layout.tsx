import { Head, Link, router, usePage } from '@inertiajs/react'
import { useEffect, type ReactNode } from 'react'
import Bell from './Bell'
import { useT } from './i18n'
import type { Shared } from './types'
import { setLanguage, type Language } from './words'

export default function Layout({ title, children }: { title: string; children: ReactNode }) {
  const { props, flash } = usePage<Shared & Record<string, unknown>>()
  const t = useT()
  // Inertia changes pages without loading the document again.
  useEffect(() => {
    setLanguage(props.locale)
  }, [props.locale])
  return (
    <>
      <Head title={title} />
      <nav className="menu">
        <Link href="/">{t('pages.nav.home')}</Link>
        <Link href="/notes">{t('pages.nav.notes')}</Link>
        {/* artery:nav */}
        {props.user ? (
          <span className="who">
            {props.account ? <a href="/account">{props.user}</a> : <span>{props.user}</span>}
            <Bell key={props.locale} />
            <button onClick={() => router.post('/auth/logout', {})}>{t('pages.nav.sign_out')}</button>
          </span>
        ) : (
          <span className="who">
            <Link href="/login">{t('pages.nav.sign_in')}</Link>
            <Link href="/signup">{t('pages.nav.sign_up')}</Link>
          </span>
        )}
      </nav>
      {flash.message ? <p role="status">{String(flash.message)}</p> : null}
      <h1>{title}</h1>
      {children}
      <p className="languages">
        {(props.languages as Language[]).map((one) => (
          <button key={one.locale} lang={one.locale} aria-pressed={one.locale === props.locale} onClick={() => router.post('/language', { locale: one.locale })}>{one.name}</button>
        ))}
      </p>
    </>
  )
}
