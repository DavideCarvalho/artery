import { useT } from './i18n'
import Layout from './Layout'

export default function Home() {
  const t = useT()
  return (
    <Layout title={t('pages.home.title')}>
      <p>
        {t('pages.home.this_page')} <code>pages/Home.tsx</code>{t('pages.home.save')}
      </p>
      <ul>
        <li><a href="/docs">{t('pages.home.docs')}</a>{t('pages.home.docs_more')}</li>
        <li><a href="/telescope">Telescope</a>{t('pages.home.telescope_more')}</li>
      </ul>
    </Layout>
  )
}
