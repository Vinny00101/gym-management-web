import { createRouter, createWebHistory } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import type { Role } from '@/lib/types'
import { useAuth } from '@/stores/auth'
import LoginView from '@/views/LoginView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    roles?: Role[]
    public?: boolean
  }
}

const staff: Role[] = ['admin', 'trainer']

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    { path: '/login', component: LoginView, meta: { public: true, title: 'Entrar' } },
    {
      path: '/',
      component: AppShell,
      children: [
        { path: '', component: () => import('@/views/HomeView.vue'), meta: { title: 'Painel' } },
        { path: 'membros', component: () => import('@/views/MembersView.vue'), meta: { title: 'Membros', roles: staff } },
        { path: 'membros/:id(\\d+)', component: () => import('@/views/MemberDetailView.vue'), meta: { title: 'Membro', roles: staff } },
        { path: 'equipe', component: () => import('@/views/StaffView.vue'), meta: { title: 'Equipe', roles: ['admin'] } },
        { path: 'relatorios', component: () => import('@/views/ReportsView.vue'), meta: { title: 'Relatórios', roles: ['admin'] } },
        { path: 'sem-frequencia', component: () => import('@/views/InactiveView.vue'), meta: { title: 'Sem frequência', roles: staff } },
        { path: 'check-ins', component: () => import('@/views/CheckInsView.vue'), meta: { title: 'Check-ins' } },
        { path: 'planos', component: () => import('@/views/PlansView.vue'), meta: { title: 'Planos de treino', roles: staff } },
        { path: 'planos/novo', component: () => import('@/views/PlanEditorView.vue'), meta: { title: 'Novo plano', roles: ['trainer'] } },
        { path: 'planos/:id(\\d+)', component: () => import('@/views/PlanView.vue'), meta: { title: 'Plano de treino', roles: staff } },
        { path: 'historico-planos', component: () => import('@/views/PlanHistoryView.vue'), meta: { title: 'Histórico de planos', roles: staff } },
        { path: 'meu-treino', component: () => import('@/views/MyWorkoutView.vue'), meta: { title: 'Meu treino', roles: ['member'] } },
        { path: 'perfil', component: () => import('@/views/ProfileView.vue'), meta: { title: 'Meu perfil', roles: ['member'] } },
        { path: ':pathMatch(.*)*', component: () => import('@/views/NotFoundView.vue'), meta: { title: 'Página não encontrada' } },
      ],
    },
  ],
})

// A navegação por papel é só conveniência: quem autoriza de fato é a API.
router.beforeEach(async (to) => {
  const auth = useAuth()
  await auth.restore()
  if (!auth.user) return to.meta.public ? true : { path: '/login', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
  if (to.meta.public) return '/'
  if (to.meta.roles && !to.meta.roles.includes(auth.user.role)) return '/'
  return true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Constancyfit` : 'Constancyfit'
})
