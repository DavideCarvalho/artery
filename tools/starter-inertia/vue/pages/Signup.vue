<script setup lang="ts">
import { useT } from './i18n'
import { useForm } from '@inertiajs/vue3'
import Layout from './Layout.vue'

const form = useForm({ email: '', password: '' })

function signUp() {
  form.post('/auth/signup', { onSuccess: () => form.reset() })
}

const t = useT()
</script>

<template>
  <Layout :title="t('pages.signup.title')">
    <form @submit.prevent="signUp">
      <label>{{ t('pages.field.email') }} <input v-model="form.email" type="email" autocomplete="email" required /></label>
      <label>{{ t('pages.field.choose_password') }} <input v-model="form.password" type="password" autocomplete="new-password" minlength="8" required /></label>
      <p v-for="(message, field) in form.errors" :key="field" class="error">{{ message }}</p>
      <button :disabled="form.processing">{{ t('pages.signup.title') }}</button>
    </form>
    <p>{{ t('pages.signup.terminal') }}</p>
  </Layout>
</template>
