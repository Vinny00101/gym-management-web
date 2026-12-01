<script setup lang="ts">
import type { DivisionType, Exercise } from '@/lib/types'

defineProps<{ divisions: { id: number; name: string; type: DivisionType; exercises: (Exercise & { notes?: string | null })[] }[] }>()
</script>

<template>
  <div class="divisions">
    <section v-for="division in divisions" :key="division.id">
      <h3>{{ division.name }}</h3>
      <p class="muted small">{{ division.type === 'day' ? 'Divisão por dia' : 'Grupo muscular' }}</p>
      <ul class="list">
        <li v-for="exercise in division.exercises" :key="exercise.id">
          <span>{{ exercise.name }}<small v-if="exercise.notes" class="muted note-line">{{ exercise.notes }}</small></span>
          <span class="dose num">{{ exercise.sets }} × {{ exercise.repetitions }}<span class="sr-only"> (séries × repetições)</span></span>
        </li>
      </ul>
      <p v-if="!division.exercises.length" class="muted">Sem exercícios ainda.</p>
    </section>
  </div>
</template>

<style scoped>
.divisions { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 16px; }
section { border: 1px solid var(--border); border-radius: var(--radius-card); padding: 18px; background: var(--tint); }
h3 { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.list { margin-top: 8px; }
.list span:first-child { overflow-wrap: anywhere; min-width: 0; }
.note-line { display: block; }
.dose { font-weight: 600; white-space: nowrap; }
</style>
