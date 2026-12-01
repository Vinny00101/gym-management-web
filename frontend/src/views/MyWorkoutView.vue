<script setup lang="ts">
import { Dumbbell } from '@lucide/vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import WorkoutDivisions from '@/components/WorkoutDivisions.vue'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const { data, error, loading, run } = useAsync(async () => ({ plan: await api.currentPlan(auth.user!.id) }))
</script>

<template>
  <div class="stack">
    <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
      <div v-if="data?.plan" class="stack">
        <header>
          <h1 class="title">{{ data.plan.name }}</h1>
          <p class="muted">{{ [data.plan.objective, data.plan.assignedAt && `desde ${formatDate(data.plan.assignedAt)}`].filter(Boolean).join(' · ') }}</p>
        </header>
        <section class="card"><WorkoutDivisions :divisions="data.plan.divisions" /></section>
      </div>
      <template v-else>
        <h1 class="title">Meu treino</h1>
        <EmptyState :icon="Dumbbell" title="Você ainda não tem um treino" text="Assim que seu instrutor definir o plano, ele aparece aqui." />
      </template>
    </AsyncBlock>
  </div>
</template>
