<script setup lang="ts">
import Layout from './Layout.vue'

defineProps<{ status: number; message: string }>()
</script>

<template>
  <Layout :title="String(status)">
    <p>{{ message }}</p>
  </Layout>
</template>
