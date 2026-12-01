<script setup lang="ts">
import { CalendarCheck, ChartColumn, Dumbbell, Eye, EyeOff, Lock, LogIn, Mail } from '@lucide/vue'
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { errorMessage } from '@/lib/http'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const visible = ref(false)
const busy = ref(false)
const error = ref('')

const features = [
  { icon: Dumbbell, title: 'Treino sempre à mão', text: 'Divisões, séries e repetições do seu plano atual.' },
  { icon: CalendarCheck, title: 'Check-in em um toque', text: 'Registre a entrada e veja seu histórico.' },
  { icon: ChartColumn, title: 'Academia em números', text: 'Frequência e horários de maior movimento.' },
]

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await auth.login(email.value.trim(), password.value)
    // Só aceita destino interno: "//host" e URLs externas caem no painel.
    const next = typeof route.query.next === 'string' ? route.query.next : '/'
    await router.replace(/^\/(?![/\\])/.test(next) ? next : '/')
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page">
    <header class="brand"><BrandLogo :size="28" /> Constancyfit <ThemeToggle class="theme" /></header>
    <main class="shell glass">
      <section class="hero">
        <svg class="line" viewBox="0 0 320 60" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path pathLength="1" d="M0 32h92l10-12 12 24 16-42 18 56 14-34 8 8h150" /></svg>
        <h2>Mais forte hoje<br><em>Melhor</em> amanhã</h2>
        <p class="muted">Membros, treinos e frequência da sua academia no mesmo lugar.</p>
        <ul>
          <li v-for="item in features" :key="item.title">
            <span class="ico"><component :is="item.icon" :size="18" :stroke-width="1.8" /></span>
            <div><b>{{ item.title }}</b><small>{{ item.text }}</small></div>
          </li>
        </ul>
      </section>
      <section class="panel">
        <form @submit.prevent="submit">
          <div class="badge"><BrandLogo :size="34" /></div>
          <div class="intro"><h1>Bem-vindo de volta</h1><p class="muted">Entre para continuar</p></div>
          <label class="field">
            <span>E-mail</span>
            <span class="with-icon"><Mail :size="16" /><input v-model="email" class="input" type="email" autocomplete="username" required autofocus placeholder="voce@exemplo.com"></span>
          </label>
          <div class="field">
            <span><label for="password">Senha</label></span>
            <span class="with-icon">
              <Lock :size="16" /><input id="password" v-model="password" class="input pass" :type="visible ? 'text' : 'password'" autocomplete="current-password" required maxlength="128">
              <button class="icon-btn eye" type="button" :aria-label="visible ? 'Ocultar senha' : 'Mostrar senha'" @click="visible = !visible"><component :is="visible ? EyeOff : Eye" :size="16" /></button>
            </span>
          </div>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <button class="btn primary" :disabled="busy"><LogIn :size="18" /> {{ busy ? 'Entrando…' : 'Entrar' }}</button>
          <p class="muted small hint">Sem acesso ou esqueceu a senha? Procure a recepção da academia.</p>
        </form>
      </section>
    </main>
  </div>
</template>

<style scoped>
.page { min-height: 100vh; padding: 20px 16px; background-image: linear-gradient(var(--grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--grid-line) 1px, transparent 1px); background-size: 48px 48px; }
.brand { max-width: 1100px; margin: 0 auto 20px; display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 700; }
.theme { margin-left: auto; }
.shell { max-width: 1100px; margin: 0 auto; border-radius: var(--radius-card); overflow: hidden; display: grid; grid-template-columns: 1fr 1fr; min-height: 620px; }
.hero { padding: 48px 40px; display: flex; flex-direction: column; justify-content: center; }
.line { color: var(--accent-fill); width: 100%; margin-bottom: 36px; }
.line path { stroke-dasharray: 1; animation: draw 1.4s ease-out; }
@keyframes draw { from { stroke-dashoffset: 1; } }
h2 { font-size: 34px; line-height: 1.15; margin-bottom: 12px; color: var(--text-soft); }
em { font-style: normal; color: var(--accent); }
ul { list-style: none; padding: 0; margin: 28px 0 0; display: grid; gap: 18px; }
li { display: flex; gap: 14px; }
li b, li small { display: block; }
li small { color: var(--text-soft); font-size: 13px; }
.panel { background: var(--surface); display: grid; place-items: center; padding: 40px 24px; border-left: 1px solid var(--border); }
form { width: 100%; max-width: 320px; display: grid; gap: 16px; }
.intro { text-align: center; }
h1 { font-size: 24px; }
.badge { justify-self: center; width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; border: 1px solid var(--border); background: radial-gradient(circle, var(--accent-tint), transparent 70%); }
.pass { padding-right: 44px; }
.eye { position: absolute; right: 2px; top: 1px; width: 38px; height: 38px; }
.hint { text-align: center; }
@media (max-width: 860px) {
  .shell { grid-template-columns: 1fr; min-height: 560px; }
  .hero { display: none; }
  .panel { border-left: 0; }
}
</style>
