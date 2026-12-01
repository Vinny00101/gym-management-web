<script setup lang="ts">
import { computed, ref } from 'vue'

const props = defineProps<{
  title: string
  unit: [string, string]
  points: { label: string; detail: string; value: number }[]
}>()

const active = ref<number | null>(null)
const max = computed(() => Math.max(...props.points.map((point) => point.value), 0))
/** Teto "redondo" e par, para o rótulo do meio ser inteiro. */
const top = computed(() => {
  if (max.value <= 2) return 2
  const step = 10 ** Math.floor(Math.log10(max.value))
  return [1, 2, 4, 6, 8, 10].map((n) => n * step).find((n) => n >= max.value && n % 2 === 0) ?? max.value * 2
})
const every = computed(() => Math.max(1, Math.ceil(props.points.length / 8)))
const text = (value: number) => `${value} ${value === 1 ? props.unit[0] : props.unit[1]}`
// O balão não pode sair do cartão nas pontas.
const shift = computed(() => {
  const at = ((active.value ?? 0) + 0.5) / props.points.length
  return at < 0.2 ? '0' : at > 0.8 ? '-100%' : '-50%'
})
</script>

<template>
  <figure class="chart">
    <div class="plot" role="group" :aria-label="title" @pointerleave="active = null">
      <span v-for="tick in [top, top / 2, 0]" :key="tick" class="tick num" :style="{ bottom: `${(tick / top) * 100}%` }"><i>{{ tick }}</i></span>
      <div class="cols">
        <button
          v-for="(point, i) in points" :key="point.detail" type="button" class="col" :class="{ on: active === i }"
          :aria-label="`${point.detail}: ${text(point.value)}`"
          @pointerenter="active = i" @focus="active = i" @blur="active = null" @click="active = i"
        >
          <span class="bar" :style="{ height: `${(point.value / top) * 100}%` }" />
        </button>
      </div>
      <div v-if="active !== null && points[active]" class="tip" :style="{ left: `${((active + 0.5) / points.length) * 100}%`, transform: `translateX(${shift})` }">
        <b>{{ text(points[active]!.value) }}</b><span>{{ points[active]!.detail }}</span>
      </div>
    </div>
    <div class="labels" aria-hidden="true">
      <span v-for="(point, i) in points" :key="point.detail">{{ i % every === 0 ? point.label : '' }}</span>
    </div>
    <details>
      <summary>Ver em tabela</summary>
      <div class="scroll">
        <table class="table">
          <thead><tr><th scope="col">Período</th><th scope="col" class="end">Total</th></tr></thead>
          <tbody><tr v-for="point in points" :key="point.detail"><td>{{ point.detail }}</td><td class="end num">{{ point.value }}</td></tr></tbody>
        </table>
      </div>
    </details>
  </figure>
</template>

<style scoped>
.chart { margin: 0; }
.plot { position: relative; height: 200px; margin: 12px 0 0 32px; }
.tick { position: absolute; left: 0; right: 0; border-top: 1px solid var(--border); }
.tick i { position: absolute; right: 100%; top: -9px; padding-right: 8px; font-style: normal; font-size: 12px; color: var(--text-muted); }
.cols { position: absolute; inset: 0; display: flex; }
.col { flex: 1; min-width: 0; padding: 0 1px; border: 0; background: none; display: flex; align-items: flex-end; justify-content: center; cursor: default; }
.bar { width: 100%; max-width: 24px; border-radius: 4px 4px 0 0; background: var(--chart); }
.col.on { background: var(--tint); }
.col.on .bar { background: var(--accent-fill); }
.tip { position: absolute; top: -8px; z-index: 2; pointer-events: none; display: grid; padding: 6px 12px; border-radius: var(--radius); background: var(--muted-bg); border: 1px solid var(--border); white-space: nowrap; line-height: 1.35; }
.tip span { color: var(--text-muted); font-size: 12px; }
.labels { display: flex; margin: 6px 0 0 32px; font-size: 12px; color: var(--text-muted); }
.labels span { flex: 1; min-width: 0; width: 0; white-space: nowrap; overflow: visible; display: flex; justify-content: center; }
details { margin-top: 12px; }
summary { cursor: pointer; color: var(--text-muted); font-size: 13px; width: fit-content; }
.scroll { max-height: 240px; overflow: auto; margin-top: 8px; }
</style>
