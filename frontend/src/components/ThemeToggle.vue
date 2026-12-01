<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
import { computed } from 'vue'
import { theme, toggleTheme } from '@/lib/theme'

const label = computed(() => (theme.value === 'light' ? 'Usar tema escuro' : 'Usar tema claro'))
</script>

<template>
  <button class="icon-btn" type="button" :aria-label="label" :title="label" @click="toggleTheme">
    <component :is="theme === 'light' ? Moon : Sun" :size="19" :stroke-width="1.8" />
  </button>
</template>
