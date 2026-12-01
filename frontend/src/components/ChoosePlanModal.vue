<script setup lang="ts">
import { ref } from 'vue'
import AsyncBlock from './AsyncBlock.vue'
import BaseModal from './BaseModal.vue'
import EmptyState from './EmptyState.vue'
import PagerBar from './PagerBar.vue'
import { api } from '@/lib/api'
import { plural } from '@/lib/format'
import { errorMessage } from '@/lib/http'
import { useAsync } from '@/lib/use-async'

const props = defineProps<{ memberId: number; currentId?: number }>()
const emit = defineEmits<{ close: []; assigned: [name: string] }>()
const search = ref('')
const page = ref(1)
const pageSize = 6
const busy = ref<number | null>(null)
const failure = ref('')
const { data, error, loading, run } = useAsync(() => api.plans({ search: search.value.trim(), page: page.value, pageSize }))

let timer: ReturnType<typeof setTimeout> | undefined
function onSearch() {
  page.value = 1
  clearTimeout(timer)
  timer = setTimeout(run, 250)
}
function go(to: number) {
  page.value = to
  void run()
}
async function use(id: number, name: string) {
  busy.value = id
  failure.value = ''
  try {
    await api.assignPlan(id, props.memberId)
    emit('assigned', name)
  } catch (reason) {
    failure.value = errorMessage(reason)
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <BaseModal title="Usar plano pronto" @close="emit('close')">
    <div class="form">
      <label class="field"><span>Buscar plano</span><input v-model="search" class="input" type="search" maxlength="120" placeholder="Nome ou objetivo" @input="onSearch"></label>
      <p v-if="failure" class="form-error" role="alert">{{ failure }}</p>
      <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
        <template v-if="data?.items.length">
          <ul class="list">
            <li v-for="plan in data.items" :key="plan.id">
              <div class="text"><b>{{ plan.name }}</b><small class="muted">{{ [plan.objective, plural(plan.divisionCount, 'divisão', 'divisões')].filter(Boolean).join(' · ') }}</small></div>
              <span v-if="plan.id === currentId" class="small accent">Treino atual</span>
              <button v-else class="btn" type="button" :disabled="busy !== null" :aria-label="`Usar ${plan.name}`" @click="use(plan.id, plan.name)">{{ busy === plan.id ? 'Aplicando…' : 'Usar' }}</button>
            </li>
          </ul>
          <PagerBar :page="page" :page-size="pageSize" :total="data.total" @go="go" />
        </template>
        <EmptyState v-else title="Nenhum plano encontrado" :text="search ? 'Mude a busca.' : 'Crie seu primeiro plano de treino.'" />
      </AsyncBlock>
    </div>
  </BaseModal>
</template>

<style scoped>
.text { min-width: 0; overflow-wrap: anywhere; }
.text b, .text small { display: block; }
</style>
