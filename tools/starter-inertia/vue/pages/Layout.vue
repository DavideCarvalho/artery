<script setup lang="ts">
import { Head, Link, router, usePage } from '@inertiajs/vue3'
import { computed } from 'vue'

defineProps<{ title: string }>()

const page = usePage()
const user = computed(() => page.props.user as string | null)
const message = computed(() => page.flash.message as string | undefined)
</script>

<template>
  <Head :title="title" />
  <nav>
    <Link href="/">Home</Link> · <Link href="/notes">Notes</Link> ·
    <!-- artery:nav -->
    <template v-if="user"><a v-if="page.props.account" href="/account">{{ user }}</a><template v-else>{{ user }}</template> <button @click="router.post('/auth/logout', {})">Sign out</button></template>
    <template v-else><Link href="/login">Sign in</Link> · <Link href="/signup">Sign up</Link></template>
  </nav>
  <p v-if="message" role="status">{{ message }}</p>
  <h1>{{ title }}</h1>
  <slot />
</template>
