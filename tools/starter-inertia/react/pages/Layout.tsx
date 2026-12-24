import { Head, Link, router, usePage } from '@inertiajs/react'
import type { ReactNode } from 'react'
import type { Shared } from './types'

export default function Layout({ title, children }: { title: string; children: ReactNode }) {
  const { props, flash } = usePage<Shared & Record<string, unknown>>()
  return (
    <>
      <Head title={title} />
      <nav>
        <Link href="/">Home</Link> · <Link href="/notes">Notes</Link> ·{' '}
        {/* artery:nav */}
        {props.user ? (
          <>
            {props.account ? <a href="/account">{props.user}</a> : props.user} <button onClick={() => router.post('/auth/logout', {})}>Sign out</button>
          </>
        ) : (
          <>
            <Link href="/login">Sign in</Link> · <Link href="/signup">Sign up</Link>
          </>
        )}
      </nav>
      {flash.message ? <p role="status">{String(flash.message)}</p> : null}
      <h1>{title}</h1>
      {children}
    </>
  )
}
