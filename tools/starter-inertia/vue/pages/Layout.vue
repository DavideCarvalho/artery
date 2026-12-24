<script setup lang="ts">
import { useT } from './i18n'
import { Head, Link, router, usePage } from '@inertiajs/vue3'
import { computed, watchEffect } from 'vue'
import Bell from './Bell.vue'
import { setLanguage, type Language } from './words'

defineProps<{ title: string }>()

const page = usePage()
const user = computed(() => page.props.user as string | null)
const message = computed(() => page.flash.message as string | undefined)
// Inertia changes pages without loading the document again.
watchEffect(() => {
  setLanguage(page.props.locale as string)
})

const t = useT()
</script>

<template>
  <Head :title="title" />
  <nav class="menu">
    <Link href="/">{{ t('pages.nav.home') }}</Link>
    <Link href="/notes">{{ t('pages.nav.notes') }}</Link>
    <!-- artery:nav -->
    <span v-if="user" class="who">
      <a v-if="page.props.account" href="/account">{{ user }}</a>
      <span v-else>{{ user }}</span>
      <Bell :key="String(page.props.locale)" />
      <button @click="router.post('/auth/logout', {})">{{ t('pages.nav.sign_out') }}</button>
    </span>
    <span v-else class="who">
      <Link href="/login">{{ t('pages.nav.sign_in') }}</Link>
      <Link href="/signup">{{ t('pages.nav.sign_up') }}</Link>
    </span>
  </nav>
  <p v-if="message" role="status">{{ message }}</p>
  <h1>{{ title }}</h1>
  <slot />
  <p class="languages">
    <button v-for="one in (page.props.languages as Language[])" :key="one.locale" :lang="one.locale" :aria-pressed="one.locale === page.props.locale" @click="router.post('/language', { locale: one.locale })">{{ one.name }}</button>
  </p>
</template>
