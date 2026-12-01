<script setup lang="ts">
import EmptyState from '@/components/EmptyState.vue'
</script>

<template>
  <section class="card">
    <EmptyState title="Página não encontrada" text="O endereço pode ter mudado ou não existir.">
      <RouterLink class="btn primary" to="/">Voltar ao painel</RouterLink>
    </EmptyState>
  </section>
</template>
