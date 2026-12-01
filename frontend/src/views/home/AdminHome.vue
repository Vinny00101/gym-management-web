<script setup lang="ts">
import { CalendarCheck, ChartColumn, UserRoundX, Users } from '@lucide/vue'
import { computed } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import BarChart from '@/components/BarChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import PersonCell from '@/components/PersonCell.vue'
import ProgressRing from '@/components/ProgressRing.vue'
import { api } from '@/lib/api'
import { addDays, daysBetween, firstName, formatDate, formatDay, formatLongDay, greeting, plural, today } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const day = today()
const { data, error, loading, run } = useAsync(async () => {
  const [active, frequency, peak, inactive, todays] = await Promise.all([
    api.members({ status: 'active', limit: 1 }),
    api.frequency(),
    api.peakHours(),
    api.inactiveMembers({ pageSize: 5 }),
    // Os relatórios ficam em cache por 5 min; o total de hoje vem ao vivo.
    api.checkIns({ from: day, to: day, pageSize: 1 }),
  ])
  return { active: active.total, frequency, peak, inactive, todays: todays.total }
})

const daily = computed(() => {
  const totals = new Map(data.value?.frequency.daily.map((item) => [item.period, item.total]))
  return daysBetween(addDays(day, -29), day).map((d) => ({ label: formatDay(d), detail: formatLongDay(d), value: totals.get(d) ?? 0 }))
})
const hours = computed(() =>
  (data.value?.peak.hours ?? []).map((h) => ({ label: `${h.hour}h`, detail: `${h.hour}h às ${h.hour + 1}h`, value: h.total })),
)
const month = computed(() => daily.value.reduce((sum, item) => sum + item.value, 0))
const metrics = computed(() => [
  { icon: CalendarCheck, label: 'Check-ins hoje', value: data.value?.todays ?? 0 },
  { icon: ChartColumn, label: 'Últimos 30 dias', value: month.value },
  { icon: Users, label: 'Membros ativos', value: data.value?.active ?? 0 },
  { icon: UserRoundX, label: 'Sem frequência', value: data.value?.inactive.total ?? 0 },
])
</script>

<template>
  <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
    <div v-if="data" class="grid">
      <section class="card span-all hero">
        <div>
          <p class="muted">{{ greeting() }}, {{ firstName(auth.user!.name) }}</p>
          <h1 class="title">Visão geral</h1>
        </div>
        <div class="row">
          <RouterLink class="btn primary" to="/check-ins"><CalendarCheck :size="18" /> Registrar check-in</RouterLink>
          <RouterLink class="btn" to="/relatorios">Ver relatórios</RouterLink>
        </div>
        <div class="metrics">
          <div v-for="item in metrics" :key="item.label" class="metric">
            <span class="ico"><component :is="item.icon" :size="18" /></span>
            <span class="muted small">{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
          </div>
        </div>
      </section>

      <section class="card span-all">
        <div class="card-head"><h2>Check-ins por dia</h2><span class="muted small">30 dias</span></div>
        <BarChart title="Check-ins por dia nos últimos 30 dias" :unit="['check-in', 'check-ins']" :points="daily" />
      </section>

      <section class="card">
        <div class="card-head"><h2>Membros frequentando</h2><span class="muted small">30 dias</span></div>
        <ProgressRing :value="Math.max(0, data.active - data.inactive.total)" :max="data.active" label="membros ativos com check-in" />
      </section>

      <section class="card">
        <div class="card-head"><h2>Movimento de hoje</h2><span class="muted small">por hora, atualiza a cada 5 min</span></div>
        <BarChart title="Check-ins de hoje por hora" :unit="['check-in', 'check-ins']" :points="hours" />
      </section>

      <section class="card span-all">
        <div class="card-head"><h2>Sem frequência há mais de 30 dias</h2><RouterLink class="link" to="/sem-frequencia">Ver todos</RouterLink></div>
        <ul v-if="data.inactive.items.length" class="list">
          <li v-for="item in data.inactive.items" :key="item.id">
            <RouterLink :to="`/membros/${item.id}`"><PersonCell :name="item.name" :detail="item.email" /></RouterLink>
            <span class="muted small">{{ item.lastCheckIn ? `Último em ${formatDate(item.lastCheckIn)}` : 'Nunca fez check-in' }}</span>
          </li>
        </ul>
        <EmptyState v-else title="Todos em dia" :text="data.active ? `${plural(data.active, 'membro ativo', 'membros ativos')} com check-in recente.` : 'Cadastre o primeiro membro para começar.'" />
      </section>
    </div>
  </AsyncBlock>
</template>

<style scoped>
.hero { display: grid; gap: 24px; min-height: 300px; align-content: space-between; }
</style>
