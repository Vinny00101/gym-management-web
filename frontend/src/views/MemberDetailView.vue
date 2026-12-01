<script setup lang="ts">
import { ArrowLeft, CalendarCheck, Dumbbell, History, Pencil, UserCog } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import AsyncBlock from '@/components/AsyncBlock.vue'
import ChoosePlanModal from '@/components/ChoosePlanModal.vue'
import BaseModal from '@/components/BaseModal.vue'
import CheckInCalendar from '@/components/CheckInCalendar.vue'
import EmptyState from '@/components/EmptyState.vue'
import MemberFormModal from '@/components/MemberFormModal.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import WorkoutDivisions from '@/components/WorkoutDivisions.vue'
import { api } from '@/lib/api'
import { STATUS_LABEL, addDays, formatDate, plural, today } from '@/lib/format'
import { errorMessage, statusOf } from '@/lib/http'
import type { Member, UserStatus } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useDirectory } from '@/stores/directory'
import { useToast } from '@/stores/toast'

const id = Number(useRoute().params.id)
const auth = useAuth()
const toast = useToast()
const directory = useDirectory()
const isAdmin = computed(() => auth.role === 'admin')
const busy = ref(false)
const modal = ref<'edit' | 'status' | 'trainer' | 'plan' | null>(null)
const nextStatus = ref<UserStatus>('active')
const trainerId = ref<number | ''>('')
const formError = ref('')
const month = ref(today().slice(0, 7))

const { data: member, error, loading, run } = useAsync(() => api.member(id))
const visits = useAsync(async () => {
  const from = `${month.value}-01`
  const to = addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1)
  const result = await api.checkIns({ memberId: id, from, to, pageSize: 31 })
  return new Set(result.items.map((item) => item.localDate.slice(0, 10)))
})
// GET /members/:id/workout-plan é só de trainer e do próprio membro.
const plan = useAsync(async () => {
  const value = auth.role === 'trainer' ? await api.currentPlan(id) : null
  // Se o membro trocou de instrutor, o treino atual pode ser de outro: aí é só leitura.
  const owned = value ? await api.plan(value.id).then(() => true, (reason) => {
    if (statusOf(reason) === 403) return false
    throw reason
  }) : false
  return { value, owned }
})
function planAssigned(name: string) {
  modal.value = null
  toast.ok(`${name} agora é o treino atual.`)
  void plan.run()
}

const team = useAsync(async () => (isAdmin.value ? directory.loadStaff() : []))

function setMonth(value: string) {
  month.value = value
  void visits.run()
}
function open(which: 'edit' | 'status' | 'trainer') {
  formError.value = ''
  nextStatus.value = member.value?.status ?? 'active'
  trainerId.value = ''
  modal.value = which
}
function updated(next: Member, message: string) {
  // Só a associação devolve o instrutor; as outras respostas não o apagam.
  member.value = { ...next, instructor: next.instructor ?? member.value?.instructor }
  directory.members = []
  modal.value = null
  toast.ok(message)
}
async function submit(action: () => Promise<void>) {
  busy.value = true
  formError.value = ''
  try {
    await action()
  } catch (reason) {
    formError.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}
const saveStatus = () => submit(async () => {
  updated(await api.setStatus(id, nextStatus.value), `Situação alterada para ${STATUS_LABEL[nextStatus.value].toLowerCase()}.`)
})
const saveTrainer = () => submit(async () => {
  const next = await api.assignTrainer(id, Number(trainerId.value))
  updated(next, `${next.instructor?.name ?? 'Instrutor'} agora acompanha este membro.`)
})
async function checkIn() {
  busy.value = true
  try {
    await api.checkIn(id)
    toast.ok('Check-in registrado.')
    void visits.run()
  } catch (reason) {
    if (statusOf(reason) === 409) toast.ok('Este membro já fez check-in hoje.')
    else toast.fail(reason)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="stack">
    <RouterLink class="row muted" to="/membros"><ArrowLeft :size="16" /> Membros</RouterLink>
    <AsyncBlock :loading="loading" :error="error" :ready="!!member" @retry="run">
      <div v-if="member" class="grid">
        <header class="page-head span-all">
          <div>
            <h1 class="title">{{ member.name }}</h1>
            <StatusBadge :status="member.status" />
          </div>
          <div v-if="isAdmin" class="row">
            <button class="btn primary" type="button" :disabled="busy || member.status !== 'active'" :title="member.status !== 'active' ? 'Só membros ativos fazem check-in' : undefined" @click="checkIn"><CalendarCheck :size="18" /> Registrar check-in</button>
            <button class="btn" type="button" @click="open('edit')"><Pencil :size="16" /> Editar</button>
          </div>
          <div v-else class="row">
            <button class="btn primary" type="button" @click="modal = 'plan'"><Dumbbell :size="18" /> Usar plano pronto</button>
            <RouterLink class="btn" :to="{ path: '/planos/novo', query: { membro: id } }">Novo plano</RouterLink>
          </div>
        </header>

        <section class="card">
          <div class="card-head"><h2>Dados</h2></div>
          <dl class="pairs">
            <div><dt>Número</dt><dd class="num">{{ member.id }}</dd></div>
            <div><dt>E-mail</dt><dd>{{ member.email }}</dd></div>
            <div v-if="member.instructor"><dt>Instrutor</dt><dd>{{ member.instructor.name }}</dd></div>
          </dl>
          <div v-if="isAdmin" class="row actions">
            <button class="btn" type="button" @click="open('status')">Alterar situação</button>
            <button class="btn" type="button" @click="open('trainer')"><UserCog :size="16" /> Associar instrutor</button>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Frequência</h2><span v-if="visits.data.value" class="muted small">{{ plural(visits.data.value.size, 'entrada', 'entradas') }} no mês</span></div>
          <AsyncBlock :loading="visits.loading.value" :error="visits.error.value" :ready="!!visits.data.value" @retry="visits.run">
            <CheckInCalendar :month="month" :days="visits.data.value!" @month="setMonth" />
          </AsyncBlock>
        </section>

        <section v-if="auth.role === 'trainer'" class="card span-all">
          <AsyncBlock :loading="plan.loading.value" :error="plan.error.value" :ready="!!plan.data.value" @retry="plan.run">
            <template v-if="plan.data.value?.value">
              <div class="card-head">
                <div>
                  <h2>{{ plan.data.value.value.name }}</h2>
                  <p class="muted">{{ [plan.data.value.value.objective, plan.data.value.value.assignedAt && `treino atual desde ${formatDate(plan.data.value.value.assignedAt)}`].filter(Boolean).join(' · ') }}</p>
                </div>
                <div v-if="plan.data.value.owned" class="row">
                  <RouterLink class="btn" :to="{ path: '/historico-planos', query: { plano: plan.data.value.value.id } }"><History :size="16" /> Histórico</RouterLink>
                  <RouterLink class="btn" :to="`/planos/${plan.data.value.value.id}`"><Pencil :size="16" /> Editar plano</RouterLink>
                </div>
              </div>
              <WorkoutDivisions :divisions="plan.data.value.value.divisions" />
            </template>
            <EmptyState v-else title="Sem treino atual" text="Use um plano que você já criou ou monte um novo.">
              <button class="btn primary" type="button" @click="modal = 'plan'">Usar plano pronto</button>
            </EmptyState>
          </AsyncBlock>
        </section>
      </div>
    </AsyncBlock>

    <MemberFormModal v-if="modal === 'edit' && member" :member="member" @close="modal = null" @saved="(m) => updated(m, 'Dados atualizados.')" />
    <ChoosePlanModal v-if="modal === 'plan'" :member-id="id" :current-id="plan.data.value?.value?.id" @close="modal = null" @assigned="planAssigned" />
    <BaseModal v-if="modal === 'status'" title="Alterar situação" @close="modal = null">
      <form class="form" @submit.prevent="saveStatus">
        <label class="field">
          <span>Situação</span>
          <select v-model="nextStatus" class="input"><option v-for="(label, value) in STATUS_LABEL" :key="value" :value="value">{{ label }}</option></select>
          <small>Inativos e suspensos não entram no sistema nem fazem check-in.</small>
        </label>
        <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
        <button class="btn primary" :disabled="busy">Salvar situação</button>
      </form>
    </BaseModal>
    <BaseModal v-if="modal === 'trainer'" title="Associar instrutor" @close="modal = null">
      <AsyncBlock :loading="team.loading.value" :error="team.error.value" :ready="!!team.data.value" @retry="team.run">
        <form v-if="directory.trainers.length" class="form" @submit.prevent="saveTrainer">
          <label class="field">
            <span>Instrutor</span>
            <select v-model="trainerId" class="input" required><option value="">Escolher…</option><option v-for="t in directory.trainers" :key="t.id" :value="t.id">{{ t.name }} ({{ t.email }})</option></select>
            <small>Substitui o instrutor atual, se houver.</small>
          </label>
          <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
          <button class="btn primary" :disabled="busy">Associar instrutor</button>
        </form>
        <EmptyState v-else title="Nenhum instrutor cadastrado"><RouterLink class="btn primary" to="/equipe">Cadastrar instrutor</RouterLink></EmptyState>
      </AsyncBlock>
    </BaseModal>
  </div>
</template>

<style scoped>
.actions { margin-top: 24px; }
</style>
