<script setup lang="ts">
import { CalendarCheck, ChartColumn, ClipboardList, Dumbbell, History, IdCard, LayoutGrid, LogOut, Menu, UserRound, UserRoundX, Users, X } from '@lucide/vue'
import { computed, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from './BrandLogo.vue'
import ThemeToggle from './ThemeToggle.vue'
import { ROLE_LABEL, initials } from '@/lib/format'
import type { Role } from '@/lib/types'
import { useAuth } from '@/stores/auth'
import { useToast } from '@/stores/toast'

const auth = useAuth()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const open = ref(false)
const leaving = ref(false)

const all: { to: string; label: string; icon: Component; roles: Role[] }[] = [
  { to: '/', label: 'Painel', icon: LayoutGrid, roles: ['admin', 'trainer', 'member'] },
  { to: '/meu-treino', label: 'Meu treino', icon: Dumbbell, roles: ['member'] },
  { to: '/membros', label: 'Membros', icon: Users, roles: ['admin', 'trainer'] },
  { to: '/planos', label: 'Planos de treino', icon: ClipboardList, roles: ['admin', 'trainer'] },
  { to: '/check-ins', label: 'Check-ins', icon: CalendarCheck, roles: ['admin', 'trainer', 'member'] },
  { to: '/relatorios', label: 'Relatórios', icon: ChartColumn, roles: ['admin'] },
  { to: '/sem-frequencia', label: 'Sem frequência', icon: UserRoundX, roles: ['admin', 'trainer'] },
  { to: '/historico-planos', label: 'Histórico de planos', icon: History, roles: ['admin', 'trainer'] },
  { to: '/equipe', label: 'Equipe', icon: IdCard, roles: ['admin'] },
  { to: '/perfil', label: 'Meu perfil', icon: UserRound, roles: ['member'] },
]
const items = computed(() => all.filter((item) => auth.role && item.roles.includes(auth.role)))
const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`))

watch(() => route.fullPath, () => (open.value = false))

async function leave() {
  leaving.value = true
  try {
    await auth.logout()
    await router.replace('/login')
  } catch (error) {
    toast.fail(error)
  } finally {
    leaving.value = false
  }
}
</script>

<template>
  <div v-if="auth.user" class="shell" @keydown.esc="open = false">
    <div v-if="open" class="scrim" @click="open = false" />
    <aside id="menu" class="sidebar" :class="{ open }">
      <RouterLink to="/" class="brand"><BrandLogo :size="22" /> Constancyfit</RouterLink>
      <nav aria-label="Principal">
        <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="nav-item" :class="{ active: isActive(item.to) }" :aria-current="isActive(item.to) ? 'page' : undefined">
          <component :is="item.icon" :size="18" :stroke-width="1.8" /> {{ item.label }}
        </RouterLink>
      </nav>
      <div class="foot">
        <button class="nav-item" type="button" :disabled="leaving" @click="leave"><LogOut :size="18" :stroke-width="1.8" /> Sair</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn toggle" type="button" :aria-label="open ? 'Fechar menu' : 'Abrir menu'" :aria-expanded="open" aria-controls="menu" @click="open = !open">
          <component :is="open ? X : Menu" :size="20" />
        </button>
        <ThemeToggle class="theme" />
        <div class="who">
          <div><b>{{ auth.user.name }}</b><small class="muted">{{ ROLE_LABEL[auth.user.role] }}</small></div>
          <span class="avatar" aria-hidden="true">{{ initials(auth.user.name) }}</span>
        </div>
      </header>
      <main class="content">
        <RouterView v-slot="{ Component: view }">
          <component :is="view" :key="route.path" class="page-in" />
        </RouterView>
      </main>
    </div>
  </div>
</template>

<style scoped>
.shell { display: flex; min-height: 100vh; }
.sidebar { width: var(--sidebar); flex: none; position: sticky; top: 0; height: 100dvh; overflow-y: auto; display: flex; flex-direction: column; padding: 22px 16px; background: var(--background); border-right: 1px solid var(--border); }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 18px; padding: 0 12px; }
nav { display: grid; gap: 4px; margin-top: 28px; }
.nav-item { display: flex; align-items: center; gap: 12px; padding: 10px 12px; width: 100%; border-radius: var(--radius); color: var(--text-soft); background: none; border: 0; text-align: left; }
.nav-item:hover { background: var(--muted-bg); }
.nav-item.active { color: var(--accent); background: linear-gradient(90deg, var(--accent-tint), transparent 76%), var(--muted-bg); box-shadow: inset 0 0 0 1px var(--border); }
.foot { margin-top: auto; border-top: 1px solid var(--border); padding-top: 12px; }
.main { flex: 1; min-width: 0; }
.topbar { height: var(--header); display: flex; align-items: center; gap: 16px; padding: 0 24px; border-bottom: 1px solid var(--border); }
.toggle { display: none; }
.theme { margin-left: auto; }
.who { display: flex; align-items: center; gap: 12px; text-align: right; min-width: 0; }
.who > div { min-width: 0; line-height: 1.3; }
.who b { display: block; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.content { padding: 24px; max-width: 1400px; margin: 0 auto; }
@media (max-width: 860px) {
  .sidebar { position: fixed; z-index: 30; inset: 0 auto 0 0; width: 264px; visibility: hidden; transform: translateX(-100%); transition: transform .2s ease, visibility .2s; }
  .sidebar.open { visibility: visible; transform: none; }
  .scrim { position: fixed; inset: 0; z-index: 20; background: var(--scrim); }
  .toggle { display: inline-grid; margin-left: -8px; }
  .topbar, .content { padding-inline: 16px; }
}
</style>
