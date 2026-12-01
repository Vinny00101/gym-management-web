<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import BarChart from '@/components/BarChart.vue'
import EmptyState from '@/components/EmptyState.vue'
import { api } from '@/lib/api'
import { addDays, daysBetween, formatDay, formatLongDay, formatMonth, plural, today } from '@/lib/format'
import { useAsync } from '@/lib/use-async'

const now = today()
const range = reactive({ from: addDays(now, -29), to: now })
const presets = [7, 30, 90]
const date = ref(now)
const invalid = computed(() =>
  !range.from || !range.to ? 'Informe as duas datas.'
  : range.from > range.to ? 'A data inicial precisa vir antes da final.'
  : range.from < addDays(range.to, -366) ? 'Escolha um período de até um ano.' : '')

const frequency = useAsync(async () => {
  const { from, to } = range
  return { from, to, ...(await api.frequency({ from, to })) }
})
const peak = useAsync(() => api.peakHours(date.value))
watch(range, () => { if (!invalid.value) void frequency.run() })
watch(date, (value) => { if (value) void peak.run() })
function preset(days: number) {
  Object.assign(range, { from: addDays(now, 1 - days), to: now })
}

const daily = computed(() => {
  const data = frequency.data.value
  if (!data) return []
  const totals = new Map(data.daily.map((item) => [item.period, item.total]))
  return daysBetween(data.from, data.to).map((d) => ({ label: formatDay(d), detail: formatLongDay(d) + `, ${d.slice(0, 4)}`, value: totals.get(d) ?? 0 }))
})
const total = computed(() => daily.value.reduce((sum, item) => sum + item.value, 0))
const monthlyMax = computed(() => Math.max(1, ...(frequency.data.value?.monthly.map((m) => m.total) ?? [])))
const hours = computed(() => (peak.data.value?.hours ?? []).map((h) => ({ label: `${h.hour}h`, detail: `${h.hour}h às ${h.hour + 1}h`, value: h.total })))
const busiest = computed(() => hours.value.reduce<{ detail: string; value: number } | null>((best, h) => (h.value > (best?.value ?? 0) ? h : best), null))
</script>

<template>
  <div class="stack">
    <header><h1 class="title">Relatórios</h1><p class="muted">Os números podem levar até 5 minutos para refletir novos check-ins.</p></header>
    <div class="filters">
      <div class="segmented" role="group" aria-label="Período">
        <button v-for="d in presets" :key="d" type="button" :aria-pressed="range.to === now && range.from === addDays(now, 1 - d)" @click="preset(d)">{{ d }} dias</button>
      </div>
      <label class="field"><span>De</span><input v-model="range.from" class="input" type="date" :max="now"></label>
      <label class="field"><span>Até</span><input v-model="range.to" class="input" type="date" :max="now"></label>
    </div>
    <p v-if="invalid" class="form-error" role="alert">{{ invalid }}</p>

    <section class="card">
      <div class="card-head"><h2>Frequência diária</h2><span v-if="frequency.data.value" class="muted small">{{ plural(total, 'check-in', 'check-ins') }}, média de {{ (total / (daily.length || 1)).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }} por dia</span></div>
      <AsyncBlock :loading="frequency.loading.value" :error="frequency.error.value" :ready="!!frequency.data.value" @retry="frequency.run">
        <BarChart title="Check-ins por dia" :unit="['check-in', 'check-ins']" :points="daily" />
      </AsyncBlock>
    </section>

    <section class="card">
      <div class="card-head"><h2>Frequência mensal</h2></div>
      <AsyncBlock :loading="frequency.loading.value" :error="frequency.error.value" :ready="!!frequency.data.value" @retry="frequency.run">
        <ul v-if="frequency.data.value?.monthly.length" class="list">
          <li v-for="m in frequency.data.value.monthly" :key="m.period">
            <span class="month">{{ formatMonth(m.period) }}</span>
            <span class="track"><i :style="{ width: `${(m.total / monthlyMax) * 100}%` }" /></span>
            <b class="num value">{{ m.total }}</b>
          </li>
        </ul>
        <EmptyState v-else title="Nenhum check-in no período" text="Escolha outro período acima." />
      </AsyncBlock>
    </section>

    <div class="filters hours"><label class="field"><span>Dia dos horários de pico</span><input v-model="date" class="input" type="date" :max="now"></label></div>
    <section class="card">
      <div class="card-head"><h2>Horários de pico</h2><span v-if="peak.data.value" class="muted small">{{ busiest ? `Mais movimento: ${busiest.detail}` : 'Sem check-ins neste dia' }}</span></div>
      <AsyncBlock :loading="peak.loading.value" :error="peak.error.value" :ready="!!peak.data.value" @retry="peak.run">
        <BarChart title="Check-ins por hora" :unit="['check-in', 'check-ins']" :points="hours" />
      </AsyncBlock>
    </section>
  </div>
</template>

<style scoped>
.month { width: 150px; flex: none; }
.month::first-letter { text-transform: uppercase; }
.track { flex: 1; min-width: 0; }
.track i { display: block; height: 16px; border-radius: 0 4px 4px 0; background: var(--chart); }
.value { min-width: 48px; text-align: right; }
.hours { margin-top: 8px; }
@media (max-width: 560px) { .month { width: 110px; } }
</style>
