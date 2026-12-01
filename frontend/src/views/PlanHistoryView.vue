<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import { api } from '@/lib/api'
import type { PlanEvent } from '@/lib/types'
import { ACTION_LABEL, formatDateTime, plural } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useDirectory } from '@/stores/directory'

const auth = useAuth()
const directory = useDirectory()
const route = useRoute()
const router = useRouter()
const planId = computed(() => {
  const id = Number(route.query.plano)
  return Number.isInteger(id) && id > 0 ? id : null
})
const number = ref<number | ''>(planId.value ?? '')
const { data, error, loading, run } = useAsync(async () => {
  const id = planId.value
  return id ? { id, ...(await api.planEvents(id)) } : null
})
watch(planId, (id) => {
  number.value = id ?? ''
  void run()
})
// Nomes são complemento: sem eles, o histórico mostra o número da pessoa.
useAsync(() => Promise.all([directory.loadMembers(), auth.role === 'admin' ? directory.loadStaff() : []]))
const label = (event: PlanEvent) =>
  event.action === 'assigned' && event.memberId ? `Compartilhado com ${directory.nameOf(event.memberId)}` : ACTION_LABEL[event.action]
const items = computed(() => [...(data.value?.items ?? [])].reverse())
const actor = (id: number) =>
  id === auth.user?.id ? 'Você' : (directory.staff.find((t) => t.id === id)?.name ?? `Instrutor nº ${id}`)
</script>

<template>
  <div class="stack">
    <h1 class="title">Histórico de planos</h1>
    <form class="filters" @submit.prevent="router.replace({ query: { plano: number } })">
      <label class="field"><span>Número do plano</span><input v-model.number="number" class="input" type="number" min="1" step="1" required inputmode="numeric"></label>
      <button class="btn primary">Ver histórico</button>
    </form>
    <section class="card">
      <EmptyState v-if="!planId" title="Escolha um plano" text="Abra o histórico pela lista de planos ou informe o número acima.">
        <RouterLink class="btn primary" to="/planos">Ver planos</RouterLink>
      </EmptyState>
      <AsyncBlock v-else :loading="loading" :error="error" :ready="!!data" @retry="run">
        <div class="card-head"><h2>Plano nº {{ data?.id }}</h2><span class="muted small">{{ plural(data?.total ?? 0, 'alteração', 'alterações') }}</span></div>
        <ol v-if="items.length" class="timeline">
          <li v-for="event in items" :key="event.id">
            <b>{{ label(event) }}</b>
            <p class="muted">{{ actor(event.actorId) }}, {{ formatDateTime(event.createdAt) }}</p>
          </li>
        </ol>
        <EmptyState v-else title="Nenhuma alteração registrada" />
      </AsyncBlock>
    </section>
  </div>
</template>

<style scoped>
.timeline { list-style: none; margin: 0; padding: 0; }
.timeline li { position: relative; padding: 0 0 20px 28px; }
.timeline li::before { content: ''; position: absolute; left: 4px; top: 6px; width: 10px; height: 10px; border-radius: 50%; background: var(--accent-fill); }
.timeline li:not(:last-child)::after { content: ''; position: absolute; left: 8px; top: 20px; bottom: -2px; width: 2px; background: var(--border); }
.timeline li:last-child { padding-bottom: 0; }
</style>
