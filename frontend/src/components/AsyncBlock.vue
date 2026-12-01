<script setup lang="ts">
import { CircleAlert } from '@lucide/vue'

// Estados comuns de uma consulta: carregando (1ª vez), erro e conteúdo.
defineProps<{ loading: boolean; error: string; ready: boolean }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="error" class="state" role="alert">
    <CircleAlert :size="22" />
    <p>{{ error }}</p>
    <button class="btn" type="button" @click="$emit('retry')">Tentar de novo</button>
  </div>
  <div v-else-if="!ready" class="skeleton" role="status"><span class="sr-only">Carregando…</span><i /><i /><i /></div>
  <div v-else :class="{ busy: loading }" :aria-busy="loading"><slot /></div>
</template>

<style scoped>
.state { display: grid; justify-items: center; gap: 12px; padding: 24px; text-align: center; color: var(--text-soft); }
.state svg { color: var(--danger); }
.skeleton { display: grid; gap: 12px; padding: 8px 0; }
.skeleton i { height: 20px; border-radius: 8px; background: var(--muted-bg); animation: pulse 1.4s ease-in-out infinite; }
.skeleton i:nth-child(2) { width: 80%; }
.skeleton i:nth-child(3) { width: 55%; }
@keyframes pulse { 50% { opacity: .45; } }
</style>
