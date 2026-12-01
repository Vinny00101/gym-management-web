<script setup lang="ts">
import { initials } from '@/lib/format'

defineProps<{ name: string; detail?: string }>()
</script>

<template>
  <div class="person">
    <span class="avatar" aria-hidden="true">{{ initials(name) }}</span>
    <div><b>{{ name }}</b><small v-if="detail">{{ detail }}</small></div>
  </div>
</template>
