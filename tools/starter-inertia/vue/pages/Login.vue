<script setup lang="ts">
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
</script>

<template>
  <Layout title="Sign in">
    <p v-if="wrong" class="error">{{ wrong }}</p>
    <p v-for="one in others" :key="one.name"><a :href="`/auth/oauth/${one.name}`">Sign in with {{ one.label }}</a></p>
    <form @submit.prevent="form.post('/auth/login')">
      <label>E-mail <input v-model="form.email" type="email" autocomplete="email" required /></label>
      <label>Password <input v-model="form.password" type="password" autocomplete="current-password" minlength="8" required /></label>
      <p v-for="(message, field) in form.errors" :key="field" class="error">{{ message }}</p>
      <button :disabled="form.processing">Sign in</button>
    </form>
    <h2>Forgot the password?</h2>
    <form @submit.prevent="forgot.post('/auth/password/forgot')">
      <label>E-mail <input v-model="forgot.email" type="email" autocomplete="email" required /></label>
      <button :disabled="forgot.processing">Send me a link</button>
    </form>
  </Layout>
</template>
