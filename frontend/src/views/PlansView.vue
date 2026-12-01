<script setup lang="ts">
import { Eye, History, Pencil, Plus, Search, UserPlus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import PagerBar from '@/components/PagerBar.vue'
import SharePlanModal from '@/components/SharePlanModal.vue'
import { api } from '@/lib/api'
import { formatDate, plural } from '@/lib/format'
import type { PlanSummary } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useToast } from '@/stores/toast'

const auth = useAuth()
const toast = useToast()
const isTrainer = computed(() => auth.role === 'trainer')
const search = ref('')
const page = ref(1)
const pageSize = 10
const sharing = ref<PlanSummary | null>(null)
const { data, error, loading, run } = useAsync(() => api.plans({ search: search.value.trim(), page: page.value, pageSize }))

let timer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  page.value = 1
  clearTimeout(timer)
  timer = setTimeout(run, 250)
})
function go(to: number) {
  page.value = to
  void run()
}
function shared(count: number) {
  toast.ok(`${sharing.value?.name} agora é o treino de mais ${plural(count, 'membro', 'membros')}.`)
  sharing.value = null
  void run()
}
const MAX_NAMES = 3
const allNames = (plan: PlanSummary) => plan.members.map((m) => m.name).join(', ')
const names = (plan: PlanSummary) =>
  plan.members.slice(0, MAX_NAMES).map((m) => m.name).join(', ') + (plan.members.length > MAX_NAMES ? '...' : '')
</script>

<template>
  <div class="stack">
    <header class="page-head">
      <div>
        <h1 class="title">Planos de treino</h1>
        <p class="muted">{{ isTrainer ? 'Todos os planos que você criou.' : 'Planos de todos os instrutores.' }}</p>
      </div>
      <RouterLink v-if="isTrainer" class="btn primary" to="/planos/novo"><Plus :size="18" /> Criar plano</RouterLink>
    </header>
    <label class="with-icon search"><span class="sr-only">Buscar plano</span><Search :size="16" /><input v-model="search" class="input" type="search" maxlength="120" placeholder="Buscar por nome ou objetivo"></label>
    <section class="card">
      <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
        <template v-if="data?.items.length">
          <ul class="list plans">
            <li v-for="plan in data.items" :key="plan.id">
              <RouterLink class="info" :to="`/planos/${plan.id}`">
                <b>{{ plan.name }}</b>
                <span class="muted small">{{ [plan.objective, plural(plan.divisionCount, 'divisão', 'divisões'), isTrainer ? '' : plan.trainer.name, `criado em ${formatDate(plan.createdAt)}`].filter(Boolean).join(' · ') }}</span>
                <span class="small names" :class="plan.members.length ? 'accent' : 'muted'" :title="allNames(plan) || undefined">{{ plan.members.length ? names(plan) : 'Sem membros' }}</span>
              </RouterLink>
              <span class="row">
                <button v-if="isTrainer" class="btn" type="button" :aria-label="`Compartilhar ${plan.name}`" @click="sharing = plan"><UserPlus :size="16" /> Compartilhar</button>
                <RouterLink class="icon-btn" :to="`/planos/${plan.id}`" :aria-label="`${isTrainer ? 'Editar' : 'Ver'} ${plan.name}`" :title="isTrainer ? 'Editar' : 'Ver'"><component :is="isTrainer ? Pencil : Eye" :size="16" /></RouterLink>
                <RouterLink class="icon-btn" :to="{ path: '/historico-planos', query: { plano: plan.id } }" :aria-label="`Histórico de ${plan.name}`" title="Histórico"><History :size="16" /></RouterLink>
              </span>
            </li>
          </ul>
          <PagerBar :page="page" :page-size="pageSize" :total="data.total" @go="go" />
        </template>
        <EmptyState v-else title="Nenhum plano encontrado" :text="search ? 'Mude a busca.' : isTrainer ? 'Crie um plano e compartilhe com seus membros.' : 'Os planos criados pelos instrutores aparecem aqui.'" />
      </AsyncBlock>
    </section>
    <SharePlanModal v-if="sharing" :plan="sharing" @close="sharing = null" @shared="shared" />
  </div>
</template>

<style scoped>
.search { width: 320px; max-width: 100%; }
.plans > li { padding: 16px 0; }
.info { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; min-width: 0; flex: 1; overflow-wrap: anywhere; }
.names { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.info b { font-size: 15px; font-weight: 600; }
@media (max-width: 560px) { .plans > li { flex-direction: column; align-items: stretch; } }
</style>
