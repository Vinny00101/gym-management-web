<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowUp, History, Plus, Save, Trash2, UserPlus } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import AsyncBlock from '@/components/AsyncBlock.vue'
import { api } from '@/lib/api'
import { plural } from '@/lib/format'
import { errorMessage } from '@/lib/http'
import type { DivisionType, FullPlan } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import PlanMembers from '@/components/PlanMembers.vue'
import SharePlanModal from '@/components/SharePlanModal.vue'
import { useDirectory } from '@/stores/directory'
import { useToast } from '@/stores/toast'

interface ExerciseDraft { key: number; id?: number; name: string; sets: number | ''; repetitions: number | ''; notes: string }
interface DivisionDraft { key: number; id?: number; name: string; type: DivisionType; exercises: ExerciseDraft[] }

const route = useRoute()
const router = useRouter()
const toast = useToast()
const directory = useDirectory()
const planId = route.params.id ? Number(route.params.id) : null

let keys = 0
const newExercise = (): ExerciseDraft => ({ key: ++keys, name: '', sets: 3, repetitions: 12, notes: '' })
const newDivision = (): DivisionDraft => ({ key: ++keys, name: '', type: 'day', exercises: [] })
// Só na criação: membro que recebe o plano assim que ele for salvo.
const memberId = ref<number | ''>('')
const draft = reactive({ name: '', objective: '', divisions: [newDivision()] })
const saved = ref('')
const snapshot = () => JSON.stringify([draft.name, draft.objective, memberId.value, draft.divisions])
const dirty = computed(() => snapshot() !== saved.value)
const plan = ref<FullPlan | null>(null)
const sharing = ref(false)
const busy = ref(false)
const formError = ref('')

function fill(source: FullPlan) {
  plan.value = source
  draft.name = source.name
  draft.objective = source.objective
  draft.divisions = source.divisions.map((d) => ({
    key: ++keys, id: d.id, name: d.name, type: d.type,
    exercises: d.exercises.map((e) => ({ key: ++keys, id: e.id, name: e.name, sets: e.sets, repetitions: e.repetitions, notes: e.notes ?? '' })),
  }))
  saved.value = snapshot()
}

const { data, error, loading, run } = useAsync(async () => {
  if (planId) {
    fill(await api.plan(planId))
    return { members: [] }
  }
  const members = await directory.loadMembers()
  const wanted = Number(route.query.membro)
  if (members.some((m) => m.id === wanted)) memberId.value = wanted
  saved.value = snapshot()
  return { members }
})

function move<T>(list: T[], from: number, by: number) {
  const [item] = list.splice(from, 1)
  if (item !== undefined) list.splice(from + by, 0, item)
}
function removeDivision(index: number) {
  const division = draft.divisions[index]
  if (division?.exercises.length && !window.confirm(`Remover a divisão "${division.name}" e seus exercícios?`)) return
  draft.divisions.splice(index, 1)
}
const payload = () => ({
  name: draft.name.trim(),
  objective: draft.objective.trim(),
  divisions: draft.divisions.map((d, i) => ({
    ...(d.id ? { id: d.id } : {}), name: d.name.trim(), type: d.type, order: i + 1,
    exercises: d.exercises.map((e, j) => ({
      ...(e.id ? { id: e.id } : {}), name: e.name.trim(), sets: Number(e.sets), repetitions: Number(e.repetitions),
      ...(e.notes.trim() ? { notes: e.notes.trim() } : {}), order: j + 1,
    })),
  })),
})

async function act(action: () => Promise<void>) {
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
const save = () => act(async () => {
  const body = payload()
  if (planId) {
    await api.updatePlan(planId, body)
    // Relê para receber os ids das divisões e exercícios novos, já ordenados.
    fill(await api.plan(planId))
    toast.ok('Plano salvo.')
    return
  }
  // A criação aceita só divisões; os exercícios entram em cada divisão criada.
  const created = await api.createPlan({
    name: body.name, objective: body.objective,
    divisions: body.divisions.map(({ name, type, order }) => ({ name, type, order })),
  })
  // Daqui em diante o plano já existe: uma falha leva à edição dele, em vez de
  // deixar o reenvio criar um segundo plano.
  try {
    if (body.divisions.some((d) => d.exercises.length)) {
      const ids = new Map(created.divisions.map((d) => [d.order, d.id]))
      await api.updatePlan(created.id, { ...body, divisions: body.divisions.map((d) => ({ ...d, id: ids.get(d.order) })) })
    }
    if (memberId.value) await api.assignPlan(created.id, memberId.value)
    toast.ok(memberId.value ? `Plano criado. Agora é o treino de ${directory.nameOf(memberId.value)}.` : 'Plano criado. Compartilhe com seus membros.')
  } catch (reason) {
    toast.fail(reason)
  }
  saved.value = snapshot()
  await router.replace(`/planos/${created.id}`)
})
async function shared(count: number) {
  sharing.value = false
  toast.ok(`Plano compartilhado com ${plural(count, 'membro', 'membros')}.`)
  try {
    // Atualiza só os membros, para não descartar edições em andamento.
    const fresh = await api.plan(planId!)
    if (plan.value) plan.value = { ...plan.value, members: fresh.members }
  } catch (reason) {
    toast.fail(reason)
  }
}

const pending = () => dirty.value && !!data.value
onBeforeRouteLeave(() => !pending() || window.confirm('Há alterações não salvas. Sair mesmo assim?'))
const warn = (event: BeforeUnloadEvent) => { if (pending()) event.preventDefault() }
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
</script>

<template>
  <div class="stack">
    <RouterLink class="row muted" to="/planos"><ArrowLeft :size="16" /> Planos de treino</RouterLink>
    <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
      <form class="stack" @submit.prevent="save">
        <header class="page-head">
          <div>
            <h1 class="title">{{ planId ? draft.name || 'Plano de treino' : 'Novo plano' }}</h1>
            <p v-if="plan" class="muted">Plano nº {{ plan.id }}</p>
          </div>
          <div v-if="plan" class="row">
            <RouterLink class="btn" :to="{ path: '/historico-planos', query: { plano: plan.id } }"><History :size="16" /> Histórico</RouterLink>
            <button class="btn" type="button" :disabled="busy || dirty" :title="dirty ? 'Salve o plano antes' : undefined" @click="sharing = true"><UserPlus :size="16" /> Compartilhar</button>
          </div>
        </header>

        <section class="card base">
          <label class="field"><span>Nome do plano</span><input v-model="draft.name" class="input" required maxlength="120" pattern=".*\S.*" placeholder="Treino A"></label>
          <label class="field"><span>Objetivo (opcional)</span><input v-model="draft.objective" class="input" maxlength="500" placeholder="Hipertrofia"></label>
          <label v-if="!planId" class="field">
            <span>Já atribuir a (opcional)</span>
            <select v-model="memberId" class="input"><option value="">Ninguém por enquanto</option><option v-for="m in data?.members" :key="m.id" :value="m.id">{{ m.name }}</option></select>
            <small>Depois de criar, você pode compartilhar com outros membros.</small>
          </label>
        </section>

        <p v-if="plan && plan.members.length > 1" class="note">Este plano é compartilhado: o que você salvar aqui muda o treino de {{ plan.members.length }} membros.</p>

        <section v-for="(division, i) in draft.divisions" :key="division.key" class="card">
          <div class="card-head">
            <h2>Divisão {{ i + 1 }}</h2>
            <div>
              <button class="icon-btn" type="button" :aria-label="`Subir divisão ${i + 1}`" :disabled="i === 0" @click="move(draft.divisions, i, -1)"><ArrowUp :size="16" /></button>
              <button class="icon-btn" type="button" :aria-label="`Descer divisão ${i + 1}`" :disabled="i === draft.divisions.length - 1" @click="move(draft.divisions, i, 1)"><ArrowDown :size="16" /></button>
              <button class="icon-btn" type="button" :aria-label="`Remover divisão ${i + 1}`" :disabled="draft.divisions.length === 1" @click="removeDivision(i)"><Trash2 :size="16" /></button>
            </div>
          </div>
          <div class="base">
            <label class="field"><span>Nome da divisão</span><input v-model="division.name" class="input" required maxlength="120" pattern=".*\S.*" :placeholder="division.type === 'day' ? 'Segunda-feira' : 'Peito e tríceps'"></label>
            <label class="field"><span>Tipo</span><select v-model="division.type" class="input"><option value="day">Por dia</option><option value="muscleGroup">Por grupo muscular</option></select></label>
          </div>
          <fieldset v-for="(exercise, j) in division.exercises" :key="exercise.key" class="exercise">
            <legend class="sr-only">Exercício {{ j + 1 }}</legend>
            <label class="field name"><span>Exercício</span><input v-model="exercise.name" class="input" required maxlength="120" pattern=".*\S.*" placeholder="Supino reto"></label>
            <label class="field"><span>Séries</span><input v-model.number="exercise.sets" class="input" type="number" min="1" max="1000" step="1" required></label>
            <label class="field"><span>Repetições</span><input v-model.number="exercise.repetitions" class="input" type="number" min="1" max="10000" step="1" required></label>
            <label class="field notes"><span>Observações</span><input v-model="exercise.notes" class="input" maxlength="500" placeholder="Opcional"></label>
            <div class="tools">
              <button class="icon-btn" type="button" :aria-label="`Subir exercício ${j + 1}`" :disabled="j === 0" @click="move(division.exercises, j, -1)"><ArrowUp :size="16" /></button>
              <button class="icon-btn" type="button" :aria-label="`Remover exercício ${j + 1}`" @click="division.exercises.splice(j, 1)"><Trash2 :size="16" /></button>
            </div>
          </fieldset>
          <button class="btn add" type="button" @click="division.exercises.push(newExercise())"><Plus :size="16" /> Adicionar exercício</button>
        </section>

        <div><button class="btn" type="button" @click="draft.divisions.push(newDivision())"><Plus :size="16" /> Adicionar divisão</button></div>
        <PlanMembers v-if="plan" :plan="plan" />
        <div class="save">
          <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
          <span v-else class="muted small">{{ planId ? (dirty ? 'Alterações não salvas' : 'Tudo salvo') : '' }}</span>
          <button class="btn primary" :disabled="busy || (!!planId && !dirty)"><Save :size="18" /> {{ busy ? 'Salvando…' : planId ? 'Salvar plano' : 'Criar plano' }}</button>
        </div>
      </form>
    </AsyncBlock>
    <SharePlanModal v-if="sharing && plan" :plan="plan" @close="sharing = false" @shared="shared" />
  </div>
</template>

<style scoped>
.base { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 16px; }
.exercise { border: 0; border-top: 1px solid var(--border); margin: 16px 0 0; padding: 16px 0 0; min-width: 0; display: grid; grid-template-columns: 2fr 88px 110px 2fr auto; gap: 12px; align-items: end; }
.add { margin-top: 16px; }
.save { position: sticky; bottom: 12px; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 12px 12px 20px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-card); }
@media (max-width: 960px) {
  .exercise { grid-template-columns: 1fr 1fr; }
  .name, .notes { grid-column: 1 / -1; }
  .tools { grid-column: 1 / -1; justify-self: end; }
}
</style>
