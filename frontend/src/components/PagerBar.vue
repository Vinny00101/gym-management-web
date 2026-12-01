<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed } from 'vue'

const props = defineProps<{ page: number; pageSize: number; total: number }>()
defineEmits<{ go: [page: number] }>()
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
</script>

<template>
  <nav v-if="total > 0" class="pager" aria-label="Paginação">
    <span class="muted small num">{{ Math.min((page - 1) * pageSize + 1, total) }}–{{ Math.min(page * pageSize, total) }} de {{ total }}</span>
    <span class="row">
      <button class="icon-btn" type="button" aria-label="Página anterior" :disabled="page <= 1" @click="$emit('go', page - 1)"><ChevronLeft :size="18" /></button>
      <span class="small num">{{ page }} / {{ pages }}</span>
      <button class="icon-btn" type="button" aria-label="Próxima página" :disabled="page >= pages" @click="$emit('go', page + 1)"><ChevronRight :size="18" /></button>
    </span>
  </nav>
</template>

<style scoped>
.pager { display: flex; justify-content: space-between; align-items: center; padding-top: 12px; }
</style>
