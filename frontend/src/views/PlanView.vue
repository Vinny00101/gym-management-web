<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useAuth } from '@/stores/auth'

// Só o instrutor edita planos; o admin consulta.
const auth = useAuth()
const PlanEditor = defineAsyncComponent(() => import('./PlanEditorView.vue'))
const PlanRead = defineAsyncComponent(() => import('./PlanReadView.vue'))
</script>

<template>
  <div>
    <PlanEditor v-if="auth.role === 'trainer'" />
    <PlanRead v-else-if="auth.role === 'admin'" />
  </div>
</template>
