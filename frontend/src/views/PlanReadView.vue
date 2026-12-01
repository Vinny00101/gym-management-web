<script setup lang="ts">
import { ArrowLeft, History } from '@lucide/vue'
import { useRoute } from 'vue-router'
import AsyncBlock from '@/components/AsyncBlock.vue'
import PlanMembers from '@/components/PlanMembers.vue'
import WorkoutDivisions from '@/components/WorkoutDivisions.vue'
import { api } from '@/lib/api'
import { useAsync } from '@/lib/use-async'

const id = Number(useRoute().params.id)
const { data, error, loading, run } = useAsync(() => api.plan(id))
</script>

<template>
  <div class="stack">
    <RouterLink class="row muted" to="/planos"><ArrowLeft :size="16" /> Planos de treino</RouterLink>
    <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
      <div v-if="data" class="stack">
        <header class="page-head">
          <div>
            <h1 class="title">{{ data.name }}</h1>
            <p class="muted">{{ [data.objective, `criado por ${data.trainer.name}`].filter(Boolean).join(' · ') }}</p>
          </div>
          <RouterLink class="btn" :to="{ path: '/historico-planos', query: { plano: id } }"><History :size="16" /> Histórico</RouterLink>
        </header>
        <section class="card"><WorkoutDivisions :divisions="data.divisions" /></section>
        <PlanMembers :plan="data" />
      </div>
    </AsyncBlock>
  </div>
</template>
