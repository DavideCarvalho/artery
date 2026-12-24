import Layout from './Layout'

export default function Error({ status, message }: { status: number; message: string }) {
  return (
    <Layout title={String(status)}>
      <p>{message}</p>
    </Layout>
  )
}
