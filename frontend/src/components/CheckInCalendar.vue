<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed } from 'vue'
import { addDays, daysBetween, formatLongDay, formatMonth, today } from '@/lib/format'

const props = defineProps<{ month: string; days: Set<string> }>()
const emit = defineEmits<{ month: [value: string] }>()

const now = today()
const first = computed(() => `${props.month}-01`)
const nextMonth = computed(() => addDays(first.value, 31).slice(0, 7))
const previous = computed(() => addDays(first.value, -1).slice(0, 7))
const list = computed(() => daysBetween(first.value, addDays(`${nextMonth.value}-01`, -1)))
const offset = computed(() => new Date(`${first.value}T00:00:00Z`).getUTCDay() + 1)
</script>

<template>
  <div>
    <div class="row between">
      <button class="icon-btn" type="button" aria-label="Mês anterior" @click="emit('month', previous)"><ChevronLeft :size="18" /></button>
      <b class="name">{{ formatMonth(month) }}</b>
      <button class="icon-btn" type="button" aria-label="Próximo mês" :disabled="month >= now.slice(0, 7)" @click="emit('month', nextMonth)"><ChevronRight :size="18" /></button>
    </div>
    <div class="cal">
      <span v-for="(d, i) in ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']" :key="i" class="head" aria-hidden="true">{{ d }}</span>
      <span
        v-for="(day, i) in list" :key="day" class="day num" :class="{ hit: days.has(day), now: day === now }"
        :style="i === 0 ? { gridColumnStart: offset } : undefined" :title="formatLongDay(day)"
      >{{ Number(day.slice(8)) }}<span v-if="days.has(day)" class="sr-only"> (presente)</span></span>
    </div>
  </div>
</template>

<style scoped>
.name::first-letter { text-transform: uppercase; }
.cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin: 8px auto 0; max-width: 360px; }
.head, .day { display: grid; place-items: center; font-size: 13px; }
.head { color: var(--text-muted); font-size: 12px; height: 28px; }
.day { aspect-ratio: 1; border-radius: var(--radius); color: var(--text-soft); }
.hit { background: var(--accent-btn); color: var(--accent-ink); font-weight: 700; }
.now { box-shadow: inset 0 0 0 1px var(--accent); }
</style>
