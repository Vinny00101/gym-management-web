<script setup lang="ts">
import { computed, ref } from 'vue'
import AsyncBlock from './AsyncBlock.vue'
import BaseModal from './BaseModal.vue'
import EmptyState from './EmptyState.vue'
import { api } from '@/lib/api'
import { normalize, plural } from '@/lib/format'
import { errorMessage } from '@/lib/http'
import type { PlanSummary } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import { useDirectory } from '@/stores/directory'

const props = defineProps<{ plan: PlanSummary }>()
const emit = defineEmits<{ close: []; shared: [count: number] }>()
const directory = useDirectory()
const search = ref('')
const chosen = ref<number[]>([])
const done = ref<number[]>([])
const saving = ref(false)
const failures = ref<string[]>([])

const { data, error, loading, run } = useAsync(directory.loadMembers)
const using = computed(() => new Set([...props.plan.members.map((m) => m.id), ...done.value]))
const list = computed(() => {
  const term = normalize(search.value.trim())
  return [...(data.value ?? [])]
    .filter((m) => normalize(`${m.name} ${m.email}`).includes(term))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
})

// A API atribui um membro por vez; quem falhar continua marcado para tentar de novo.
async function share() {
  saving.value = true
  failures.value = []
  for (const id of [...chosen.value]) {
    try {
      await api.assignPlan(props.plan.id, id)
      done.value.push(id)
      chosen.value = chosen.value.filter((item) => item !== id)
    } catch (reason) {
      failures.value.push(`${directory.nameOf(id)}: ${errorMessage(reason)}`)
    }
  }
  saving.value = false
  if (!failures.value.length) emit('shared', done.value.length)
}
function close() {
  if (saving.value) return
  if (done.value.length) emit('shared', done.value.length)
  else emit('close')
}
</script>

<template>
  <BaseModal :title="`Compartilhar ${plan.name}`" @close="close">
    <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
      <EmptyState v-if="!data?.length" title="Nenhum membro associado" text="O administrador associa os membros a você." />
      <form v-else class="form" @submit.prevent="share">
        <p class="muted small">O plano vira o treino atual de quem você marcar e substitui o treino que a pessoa tem hoje. Se você editar o plano depois, muda para todos.</p>
        <label class="field"><span>Buscar membro</span><input v-model="search" class="input" type="search" placeholder="Nome ou e-mail"></label>
        <ul class="list members">
          <li v-for="m in list" :key="m.id">
            <label class="pick">
              <input v-if="using.has(m.id)" type="checkbox" checked disabled>
              <input v-else v-model="chosen" type="checkbox" :value="m.id" :disabled="saving">
              <span><b>{{ m.name }}</b><small class="muted">{{ m.email }}</small></span>
            </label>
            <span v-if="using.has(m.id)" class="small accent">Já usa</span>
          </li>
          <li v-if="!list.length" class="muted">Nenhum membro encontrado.</li>
        </ul>
        <div v-if="failures.length" class="form-error" role="alert"><p v-for="text in failures" :key="text">{{ text }}</p></div>
        <button class="btn primary" :disabled="saving || !chosen.length">{{ saving ? 'Compartilhando…' : chosen.length ? `Compartilhar com ${plural(chosen.length, 'membro', 'membros')}` : 'Escolha os membros' }}</button>
      </form>
    </AsyncBlock>
  </BaseModal>
</template>

<style scoped>
.members { max-height: 280px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); padding: 0 14px; }
.pick { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; cursor: pointer; }
.pick input { accent-color: var(--accent-fill); width: 18px; height: 18px; flex: none; }
.pick span { min-width: 0; overflow-wrap: anywhere; }
.pick b, .pick small { display: block; }
</style>
