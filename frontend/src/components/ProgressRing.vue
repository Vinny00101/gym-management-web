<script setup lang="ts">
defineProps<{ value: number; max: number; label: string }>()
</script>

<template>
  <div class="ring" role="img" :aria-label="`${value} de ${max} ${label}`" :style="{ '--p': max ? Math.min(100, (value / max) * 100) : 0 }">
    <div><strong>{{ value }}<small class="muted"> / {{ max }}</small></strong><span class="muted small">{{ label }}</span></div>
  </div>
</template>

<style scoped>
.ring { position: relative; width: 190px; aspect-ratio: 1; margin: 4px auto; display: grid; place-items: center; text-align: center; }
.ring::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(var(--accent-fill) calc(var(--p) * 1%), var(--muted-bg) 0); mask: radial-gradient(closest-side, transparent 81%, #000 82%); }
.ring > div { display: grid; max-width: 120px; line-height: 1.3; }
strong { font-size: 32px; font-weight: 600; }
strong small { font-size: 16px; font-weight: 400; }
</style>
