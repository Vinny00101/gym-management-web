<script setup lang="ts">
import { CalendarCheck } from '@lucide/vue'
import { computed, reactive, ref, watch } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import CheckInCalendar from '@/components/CheckInCalendar.vue'
import EmptyState from '@/components/EmptyState.vue'
import PagerBar from '@/components/PagerBar.vue'
import PersonCell from '@/components/PersonCell.vue'
import { api } from '@/lib/api'
import { addDays, formatLongDay, formatTime, plural, today } from '@/lib/format'
import { statusOf } from '@/lib/http'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useDirectory } from '@/stores/directory'
import { useToast } from '@/stores/toast'

const auth = useAuth()
const directory = useDirectory()
const toast = useToast()
const isMember = computed(() => auth.role === 'member')
const now = today()
const pageSize = 15
const page = ref(1)
const filter = reactive({ memberId: '' as number | '', from: addDays(now, -29), to: now })
const invalid = computed(() => (filter.from && filter.to && filter.from > filter.to ? 'A data inicial precisa vir antes da final.' : ''))
const month = ref(now.slice(0, 7))
const target = ref<number | ''>('')
const sending = ref(false)

// Sem nomes a lista ainda funciona (mostra o número do membro).
const names = useAsync(async () => (isMember.value ? [] : directory.loadMembers()))
const sorted = computed(() => [...directory.members].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
const { data, error, loading, run } = useAsync(() => api.checkIns({ ...filter, memberId: filter.memberId || undefined, page: page.value, pageSize }))
const calendar = useAsync(async () => {
  if (!isMember.value) return new Set<string>()
  const from = `${month.value}-01`
  const result = await api.checkIns({ from, to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1), pageSize: 31 })
  return new Set(result.items.map((item) => item.localDate.slice(0, 10)))
})
watch(filter, () => {
  if (invalid.value) return
  page.value = 1
  void run()
})
function go(to: number) {
  page.value = to
  void run()
}
function setMonth(value: string) {
  month.value = value
  void calendar.run()
}
async function register() {
  sending.value = true
  try {
    await api.checkIn(isMember.value ? undefined : Number(target.value))
    toast.ok(isMember.value ? 'Check-in registrado. Bom treino!' : `Check-in de ${directory.nameOf(Number(target.value))} registrado.`)
    target.value = ''
    void run()
    void calendar.run()
  } catch (reason) {
    if (statusOf(reason) === 409) toast.ok('O check-in de hoje já estava registrado.')
    else toast.fail(reason)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div class="stack">
    <header class="page-head">
      <h1 class="title">{{ isMember ? 'Meus check-ins' : 'Check-ins' }}</h1>
      <button v-if="isMember" class="btn primary" type="button" :disabled="sending || calendar.data.value?.has(now)" @click="register"><CalendarCheck :size="18" /> {{ calendar.data.value?.has(now) ? 'Presente hoje' : 'Fazer check-in' }}</button>
    </header>

    <section v-if="auth.role === 'admin'" class="card">
      <div class="card-head"><h2>Registrar entrada</h2></div>
      <p v-if="names.error.value" class="form-error" role="alert">{{ names.error.value }} <button class="link" type="button" @click="names.run">Tentar de novo</button></p>
      <form v-else class="filters" @submit.prevent="register">
        <label class="field grow">
          <span>Membro</span>
          <select v-model="target" class="input" required>
            <option value="">{{ names.loading.value ? 'Carregando…' : 'Escolher membro ativo…' }}</option>
            <option v-for="m in sorted.filter((m) => m.status === 'active')" :key="m.id" :value="m.id">{{ m.name }} ({{ m.email }})</option>
          </select>
        </label>
        <button class="btn primary" :disabled="sending || !target"><CalendarCheck :size="18" /> Registrar check-in</button>
      </form>
    </section>

    <section v-if="isMember" class="card">
      <AsyncBlock :loading="calendar.loading.value" :error="calendar.error.value" :ready="!!calendar.data.value" @retry="calendar.run">
        <CheckInCalendar :month="month" :days="calendar.data.value!" @month="setMonth" />
      </AsyncBlock>
    </section>

    <div class="filters">
      <label v-if="!isMember" class="field">
        <span>Membro</span>
        <select v-model="filter.memberId" class="input pick"><option value="">Todos</option><option v-for="m in sorted" :key="m.id" :value="m.id">{{ m.name }}</option></select>
      </label>
      <label class="field"><span>De</span><input v-model="filter.from" class="input" type="date" :max="now"></label>
      <label class="field"><span>Até</span><input v-model="filter.to" class="input" type="date" :max="now"></label>
    </div>
    <p v-if="invalid" class="form-error" role="alert">{{ invalid }}</p>

    <section class="card">
      <div class="card-head"><h2>Histórico</h2><span v-if="data" class="muted small">{{ plural(data.total, 'entrada', 'entradas') }}</span></div>
      <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
        <template v-if="data?.items.length">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th v-if="!isMember" scope="col">Membro</th><th scope="col">Dia</th><th scope="col">Hora</th></tr></thead>
              <tbody>
                <tr v-for="item in data.items" :key="item.id">
                  <td v-if="!isMember"><RouterLink :to="`/membros/${item.memberId}`"><PersonCell :name="directory.nameOf(item.memberId)" /></RouterLink></td>
                  <td>{{ formatLongDay(item.localDate) }}</td>
                  <td class="num">{{ formatTime(item.checkedInAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <PagerBar :page="page" :page-size="pageSize" :total="data.total" @go="go" />
        </template>
        <EmptyState v-else title="Nenhum check-in no período" text="Mude as datas para ver outras entradas." />
      </AsyncBlock>
    </section>
  </div>
</template>

<style scoped>
.grow { flex: 1 1 260px; }
.grow .input { width: 100%; }
.pick { max-width: 260px; }
</style>
