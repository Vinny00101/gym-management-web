<script setup lang="ts">
import { UserPlus } from '@lucide/vue'
import EmptyState from './EmptyState.vue'
import PersonCell from './PersonCell.vue'
import { formatDate, plural } from '@/lib/format'
import type { PlanSummary } from '@/lib/types'

defineProps<{ plan: PlanSummary; canShare?: boolean }>()
defineEmits<{ share: [] }>()
</script>

<template>
  <section class="card">
    <div class="card-head">
      <div>
        <h2>Membros com este plano</h2>
        <p class="muted small">{{ plan.members.length ? plural(plan.members.length, 'membro usa', 'membros usam') + ' como treino atual' : 'Ninguém usa este plano agora' }}</p>
      </div>
      <button v-if="canShare" class="btn" type="button" @click="$emit('share')"><UserPlus :size="16" /> Compartilhar</button>
    </div>
    <ul v-if="plan.members.length" class="list">
      <li v-for="m in plan.members" :key="m.id">
        <RouterLink :to="`/membros/${m.id}`"><PersonCell :name="m.name" /></RouterLink>
        <span v-if="m.assignedAt" class="muted small">Desde {{ formatDate(m.assignedAt) }}</span>
      </li>
    </ul>
    <EmptyState v-else title="Plano sem membros" :text="canShare ? 'Compartilhe para que ele vire o treino de alguém.' : undefined" />
  </section>
</template>
