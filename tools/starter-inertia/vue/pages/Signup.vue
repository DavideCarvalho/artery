<script setup lang="ts">
import { useForm } from '@inertiajs/vue3'
import Layout from './Layout.vue'

const form = useForm({ email: '', password: '' })

function signUp() {
  form.post('/auth/signup', { onSuccess: () => form.reset() })
}
</script>

<template>
  <Layout title="Sign up">
    <form @submit.prevent="signUp">
      <label>E-mail <input v-model="form.email" type="email" autocomplete="email" required /></label>
      <label>Choose a password <input v-model="form.password" type="password" autocomplete="new-password" minlength="8" required /></label>
      <p v-for="(message, field) in form.errors" :key="field" class="error">{{ message }}</p>
      <button :disabled="form.processing">Sign up</button>
    </form>
    <p>E-mails are printed in the terminal while you work.</p>
  </Layout>
</template>
