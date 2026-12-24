<script lang="ts">
  import Layout from './Layout.svelte'

  let { status, message }: { status: number; message: string } = $props()
</script>

<Layout title={String(status)}>
  <p>{message}</p>
</Layout>
