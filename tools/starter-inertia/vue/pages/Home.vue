<script setup lang="ts">
import { useT } from './i18n'
import Layout from './Layout.vue'

const t = useT()
</script>

<template>
  <Layout :title="t('pages.home.title')">
    <p>{{ t('pages.home.this_page') }} <code>pages/Home.vue</code>{{ t('pages.home.save') }}</p>
    <ul>
      <li><a href="/docs">{{ t('pages.home.docs') }}</a>{{ t('pages.home.docs_more') }}</li>
      <li><a href="/telescope">Telescope</a>{{ t('pages.home.telescope_more') }}</li>
    </ul>
  </Layout>
</template>
