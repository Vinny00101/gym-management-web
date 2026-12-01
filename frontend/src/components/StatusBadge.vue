<script setup lang="ts">
import { STATUS_LABEL } from '@/lib/format'
import type { UserStatus } from '@/lib/types'

defineProps<{ status: UserStatus }>()
</script>

<template><span class="badge" :class="status">{{ STATUS_LABEL[status] }}</span></template>

<style scoped>
.badge { --c: var(--text-muted); display: inline-flex; align-items: center; gap: 8px; padding: 2px 10px; border-radius: 99px; border: 1px solid var(--border); font-size: 12px; font-weight: 500; white-space: nowrap; }
.badge::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
.active { --c: var(--accent-fill); }
.inactive::before { background: none; border: 2px solid var(--c); }
.suspended { --c: var(--warn); }
.suspended::before { border-radius: 2px; }
</style>
