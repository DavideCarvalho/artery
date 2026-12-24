import Layout from './Layout'

export default function Home() {
  return (
    <Layout title="It works.">
      <p>
        This page is <code>pages/Home.tsx</code>. Save it and the browser shows the change.
      </p>
      <ul>
        <li><a href="/docs">API docs</a>: every route, and a button to try it</li>
        <li><a href="/telescope">Telescope</a>: what each request did</li>
      </ul>
    </Layout>
  )
}
