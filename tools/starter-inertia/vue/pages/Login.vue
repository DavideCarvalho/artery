<script setup lang="ts">
import { useT } from './i18n'
import { useForm, usePage } from '@inertiajs/vue3'
import { onMounted, ref } from 'vue'
import Layout from './Layout.vue'
import { problem, providers, type Provider } from './providers'

const form = useForm({ email: '', password: '' })
const forgot = useForm({ email: '' })
const wrong = problem()
const others = ref<Provider[]>([])
onMounted(async () => {
  if (usePage().props.account) others.value = await providers()
})

const t = useT()
</script>

<template>
  <Layout :title="t('pages.login.title')">
    <p v-if="wrong" class="error">{{ t(wrong) }}</p>
    <p v-for="one in others" :key="one.name"><a :href="`/auth/oauth/${one.name}`">{{ t('pages.login.with', { label: one.label }) }}</a></p>
    <form @submit.prevent="form.post('/auth/login')">
      <label>{{ t('pages.field.email') }} <input v-model="form.email" type="email" autocomplete="email" required /></label>
      <label>{{ t('pages.field.password') }} <input v-model="form.password" type="password" autocomplete="current-password" minlength="8" required /></label>
      <p v-for="(message, field) in form.errors" :key="field" class="error">{{ message }}</p>
      <button :disabled="form.processing">{{ t('pages.login.title') }}</button>
    </form>
    <h2>{{ t('pages.login.forgot') }}</h2>
    <form @submit.prevent="forgot.post('/auth/password/forgot')">
      <label>{{ t('pages.field.email') }} <input v-model="forgot.email" type="email" autocomplete="email" required /></label>
      <button :disabled="forgot.processing">{{ t('pages.login.send_link') }}</button>
    </form>
  </Layout>
</template>
