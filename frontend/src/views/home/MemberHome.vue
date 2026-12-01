<script setup lang="ts">
import { CalendarCheck, CircleCheck, Dumbbell } from '@lucide/vue'
import { computed, ref } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import ProgressRing from '@/components/ProgressRing.vue'
import { api } from '@/lib/api'
import { firstName, formatDate, formatDateTime, formatTime, greeting, plural, today } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { statusOf } from '@/lib/http'
import { useAuth } from '@/stores/auth'
import { useToast } from '@/stores/toast'

const auth = useAuth()
const toast = useToast()
const sending = ref(false)
const { data, error, loading, run } = useAsync(async () => {
  const [plan, checkIns] = await Promise.all([
    api.currentPlan(auth.user!.id),
    // Padrão da API: últimos 30 dias, no máximo um check-in por dia.
    api.checkIns({ pageSize: 30 }),
  ])
  return { plan, checkIns }
})
const todays = computed(() => data.value?.checkIns.items.find((item) => item.localDate.slice(0, 10) === today()))

async function checkIn() {
  sending.value = true
  try {
    await api.checkIn()
    toast.ok('Check-in registrado. Bom treino!')
  } catch (reason) {
    if (statusOf(reason) === 409) toast.ok('Seu check-in de hoje já estava registrado.')
    else toast.fail(reason)
  } finally {
    sending.value = false
  }
  await run()
}
</script>

<template>
  <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
    <div v-if="data" class="grid">
      <section class="card span-all hero">
        <div>
          <p class="muted">{{ greeting() }}, {{ firstName(auth.user!.name) }}</p>
          <h1 class="title">{{ todays ? 'Presença confirmada' : 'Pronto para treinar?' }}</h1>
        </div>
        <p v-if="todays" class="row done"><CircleCheck :size="22" /> Você entrou hoje às {{ formatTime(todays.checkedInAt) }}.</p>
        <div v-else><button class="btn primary big" type="button" :disabled="sending" @click="checkIn"><CalendarCheck :size="20" /> {{ sending ? 'Registrando…' : 'Fazer check-in' }}</button></div>
      </section>

      <section class="card">
        <div class="card-head"><h2>Sua frequência</h2><RouterLink class="link" to="/check-ins">Histórico</RouterLink></div>
        <ProgressRing :value="data.checkIns.total" :max="30" label="dias com treino" />
      </section>

      <section class="card">
        <div class="card-head"><h2>Últimas entradas</h2></div>
        <ul v-if="data.checkIns.items.length" class="list">
          <li v-for="item in data.checkIns.items.slice(0, 5)" :key="item.id"><span>{{ formatDateTime(item.checkedInAt) }}</span></li>
        </ul>
        <EmptyState v-else title="Nenhuma entrada em 30 dias" text="Faça seu primeiro check-in ao chegar na academia." />
      </section>

      <section class="card span-all">
        <div class="card-head"><h2>Treino atual</h2><RouterLink v-if="data.plan" class="link" to="/meu-treino">Abrir treino</RouterLink></div>
        <div v-if="data.plan" class="plan">
          <span class="chip"><Dumbbell :size="18" /></span>
          <div>
            <b>{{ data.plan.name }}</b>
            <p class="muted">{{ [data.plan.objective, plural(data.plan.divisions.length, 'divisão', 'divisões'), data.plan.assignedAt && `desde ${formatDate(data.plan.assignedAt)}`].filter(Boolean).join(' · ') }}</p>
          </div>
        </div>
        <EmptyState v-else title="Você ainda não tem um treino" text="Seu instrutor define o plano e ele aparece aqui." />
      </section>
    </div>
  </AsyncBlock>
</template>

<style scoped>
.hero { display: grid; gap: 24px; min-height: 220px; align-content: space-between; }
.done { color: var(--accent); font-weight: 500; }
.plan { display: flex; gap: 14px; align-items: center; overflow-wrap: anywhere; }
</style>
