<script setup lang="ts">
import { Inbox } from '@lucide/vue'
import type { Component } from 'vue'

defineProps<{ title: string; text?: string; icon?: Component }>()
</script>

<template>
  <div class="empty">
    <span class="ico"><component :is="icon ?? Inbox" :size="18" /></span>
    <b>{{ title }}</b>
    <p v-if="text" class="muted">{{ text }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty { display: grid; justify-items: center; gap: 8px; padding: 28px 16px; text-align: center; }
p { max-width: 44ch; }
</style>
