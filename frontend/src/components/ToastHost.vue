<script setup lang="ts">
import { CircleAlert, CircleCheck, X } from '@lucide/vue'
import { useToast } from '@/stores/toast'

const toast = useToast()
</script>

<template>
  <div class="toasts" aria-live="polite">
    <div v-for="item in toast.items" :key="item.id" class="toast" :class="item.kind">
      <component :is="item.kind === 'ok' ? CircleCheck : CircleAlert" :size="18" />
      <span>{{ item.text }}</span>
      <button class="icon-btn" type="button" aria-label="Fechar aviso" @click="toast.dismiss(item.id)"><X :size="16" /></button>
    </div>
  </div>
</template>

<style scoped>
.toasts { position: fixed; z-index: 50; right: 16px; bottom: 16px; display: grid; gap: 8px; width: min(380px, calc(100vw - 32px)); }
.toast { display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 16px; background: var(--muted-bg); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); }
.toast span { flex: 1; }
.toast.ok > svg { color: var(--accent); }
.toast.error > svg { color: var(--danger); }
</style>
