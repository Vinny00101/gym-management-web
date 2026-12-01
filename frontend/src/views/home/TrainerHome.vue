<script setup lang="ts">
import { CalendarCheck, ClipboardList, UserRoundX, Users } from '@lucide/vue'
import { computed } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import PersonCell from '@/components/PersonCell.vue'
import ProgressRing from '@/components/ProgressRing.vue'
import { api } from '@/lib/api'
import { firstName, formatDate, formatDateTime, greeting } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useDirectory } from '@/stores/directory'

const auth = useAuth()
const directory = useDirectory()
const { data, error, loading, run } = useAsync(async () => {
  const [members, inactive, checkIns] = await Promise.all([
    directory.loadMembers(),
    api.inactiveMembers({ pageSize: 5 }),
    api.checkIns({ pageSize: 6 }),
  ])
  return { members, inactive, checkIns, active: members.filter((m) => m.status === 'active').length }
})
const metrics = computed(() => [
  { icon: Users, label: 'Meus membros', value: data.value?.members.length ?? 0 },
  { icon: CalendarCheck, label: 'Check-ins em 30 dias', value: data.value?.checkIns.total ?? 0 },
  { icon: UserRoundX, label: 'Sem frequência', value: data.value?.inactive.total ?? 0 },
])
</script>

<template>
  <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
    <div v-if="data" class="grid">
      <section class="card span-all hero">
        <div>
          <p class="muted">{{ greeting() }}, {{ firstName(auth.user!.name) }}</p>
          <h1 class="title">Seus membros</h1>
        </div>
        <div class="row">
          <RouterLink class="btn primary" to="/planos/novo"><ClipboardList :size="18" /> Criar plano de treino</RouterLink>
          <RouterLink class="btn" to="/membros">Ver membros</RouterLink>
        </div>
        <div class="metrics">
          <div v-for="item in metrics" :key="item.label" class="metric">
            <span class="ico"><component :is="item.icon" :size="18" /></span>
            <span class="muted small">{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>Membros frequentando</h2><span class="muted small">30 dias</span></div>
        <ProgressRing :value="Math.max(0, data.active - data.inactive.total)" :max="data.active" label="membros ativos com check-in" />
      </section>

      <section class="card">
        <div class="card-head"><h2>Últimas entradas</h2><RouterLink class="link" to="/check-ins">Ver todas</RouterLink></div>
        <ul v-if="data.checkIns.items.length" class="list">
          <li v-for="item in data.checkIns.items" :key="item.id">
            <RouterLink :to="`/membros/${item.memberId}`"><PersonCell :name="directory.nameOf(item.memberId)" /></RouterLink>
            <span class="muted small">{{ formatDateTime(item.checkedInAt) }}</span>
          </li>
        </ul>
        <EmptyState v-else title="Nenhuma entrada" text="Os check-ins dos seus membros aparecem aqui." />
      </section>

      <section class="card span-all">
        <div class="card-head"><h2>Sem frequência há mais de 30 dias</h2><RouterLink class="link" to="/sem-frequencia">Ver todos</RouterLink></div>
        <ul v-if="data.inactive.items.length" class="list">
          <li v-for="item in data.inactive.items" :key="item.id">
            <RouterLink :to="`/membros/${item.id}`"><PersonCell :name="item.name" :detail="item.email" /></RouterLink>
            <span class="muted small">{{ item.lastCheckIn ? `Último em ${formatDate(item.lastCheckIn)}` : 'Nunca fez check-in' }}</span>
          </li>
        </ul>
        <EmptyState v-else :title="data.active ? 'Todos em dia' : 'Nenhum membro associado'" :text="data.active ? undefined : 'O administrador associa os membros a você.'" />
      </section>
    </div>
  </AsyncBlock>
</template>

<style scoped>
.hero { display: grid; gap: 24px; min-height: 300px; align-content: space-between; }
</style>
